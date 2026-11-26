import { Request, Response } from 'express';
import { Types } from 'mongoose';
import {
  CarbonAssessment,
  CarbonReviewStatus,
} from '../models';
import {
  CarbonAssessmentInput,
  decideCarbonAssessment,
  getSupplierCarbonAssessment,
  getVerifierCarbonAssessment,
  saveCarbonAssessment,
  saveCarbonAssessmentDraft,
} from '../services/carbon.service';

type JsonRecord = Record<string, unknown>;

class InputValidationError extends Error {}

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function invalid(response: Response, message: string): void {
  response.status(400).json({ error: { code: 'VALIDATION_ERROR', message } });
}

function objectId(request: Request, key: string, response: Response): string | null {
  const value = request.params[key];
  if (typeof value !== 'string' || !Types.ObjectId.isValid(value)) {
    invalid(response, `A valid ${key} is required.`);
    return null;
  }
  return value;
}

function nonNegative(value: unknown, name: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new InputValidationError(`${name} must be a non-negative number.`);
  }
  return value;
}

function positive(value: unknown, name: string): number {
  const parsed = nonNegative(value, name);
  if (parsed <= 0) throw new InputValidationError(`${name} must be greater than zero.`);
  return parsed;
}

function text(value: unknown, name: string, maxLength: number, optional = false): string | undefined {
  if (optional && (value === undefined || value === null || value === '')) return undefined;
  if (typeof value !== 'string' || !value.trim() || value.trim().length > maxLength) {
    throw new InputValidationError(`${name} is required and must be at most ${maxLength} characters.`);
  }
  return value.trim();
}

function evidence(value: unknown, name: string): Types.ObjectId[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.some((id) => typeof id !== 'string' || !Types.ObjectId.isValid(id))) {
    throw new InputValidationError(`${name} must contain valid uploaded document identifiers.`);
  }
  return value.map((id) => new Types.ObjectId(String(id)));
}

function hasEvidence(value: unknown): boolean {
  return Array.isArray(value) && value.length > 0;
}

function isTransportMode(
  value: unknown,
): value is Exclude<CarbonAssessmentInput['transportation'][number]['mode'], undefined> {
  return value === 'ROAD' || value === 'RAIL' || value === 'AIR' || value === 'SEA';
}

function recordList(value: unknown, name: string): JsonRecord[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 100 || value.some((item) => !isRecord(item))) {
    throw new InputValidationError(`${name} must contain at most 100 records.`);
  }
  return value as JsonRecord[];
}

function parseCarbonInputLegacy(body: unknown): CarbonAssessmentInput {
  if (!isRecord(body)) throw new InputValidationError('Carbon assessment data must be an object.');
  const electricity = body['electricity'];
  const waste = body['waste'];
  const water = body['water'];
  if (!isRecord(electricity) || !isRecord(waste) || !isRecord(water)) {
    throw new InputValidationError('Electricity, waste and water sections are required.');
  }
  const source = electricity['source'];
  if (source !== 'GRID' && source !== 'RENEWABLE' && source !== 'MIXED') {
    throw new InputValidationError('Electricity source must be GRID, RENEWABLE or MIXED.');
  }
  const renewablePercentage = nonNegative(electricity['renewablePercentage'], 'Renewable share');
  if (renewablePercentage > 100) throw new InputValidationError('Renewable share cannot exceed 100.');
  if (source === 'GRID' && renewablePercentage !== 0) {
    throw new InputValidationError('Grid electricity must have a renewable share of 0%.');
  }
  if (source === 'RENEWABLE' && renewablePercentage !== 100) {
    throw new InputValidationError('Renewable electricity must have a renewable share of 100%.');
  }
  if (source === 'MIXED' && (renewablePercentage <= 0 || renewablePercentage >= 100)) {
    throw new InputValidationError('Mixed electricity must have a renewable share greater than 0% and less than 100%.');
  }

  const start = new Date(String(body['reportingPeriodStart'] ?? ''));
  const end = new Date(String(body['reportingPeriodEnd'] ?? ''));
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime())) {
    throw new InputValidationError('Reporting period start and end must be valid dates.');
  }
  if (start > end) {
    throw new InputValidationError('The reporting period start must not follow its end.');
  }
  const waterUnit = water['unit'];
  if (waterUnit !== 'L' && waterUnit !== 'm3') {
    throw new InputValidationError('Water unit must be L or m3.');
  }

  const fuels = recordList(body['fuels'], 'Fuels').flatMap((raw, index) => {
    if (!raw['key'] && !raw['quantity'] && !raw['unit'] && !hasEvidence(raw['evidenceDocumentIds'])) return [];
    return [{
      key: text(raw['key'], `Fuel ${index + 1} type`, 120) ?? '',
      quantity: positive(raw['quantity'], `Fuel ${index + 1} quantity`),
      unit: text(raw['unit'], `Fuel ${index + 1} unit`, 40) ?? '',
      evidenceDocumentIds: evidence(raw['evidenceDocumentIds'], `Fuel ${index + 1} evidence`),
    }];
  });
  const materials = recordList(body['materials'], 'Materials').flatMap((raw, index) => {
    if (!raw['key'] && !raw['category'] && !raw['quantity'] && !raw['unit'] &&
      !raw['recycledPercentage'] && !raw['supplier'] && !hasEvidence(raw['evidenceDocumentIds'])) return [];
    const recycledPercentage = nonNegative(raw['recycledPercentage'], `Material ${index + 1} recycled content`);
    if (recycledPercentage > 100) throw new InputValidationError(`Material ${index + 1} recycled content cannot exceed 100.`);
    return [{
      key: text(raw['key'], `Material ${index + 1} name`, 120) ?? '',
      category: text(raw['category'], `Material ${index + 1} category`, 120) ?? '',
      quantity: positive(raw['quantity'], `Material ${index + 1} quantity`),
      unit: text(raw['unit'], `Material ${index + 1} unit`, 40) ?? '',
      recycledPercentage,
      supplier: text(raw['supplier'], `Material ${index + 1} supplier`, 160, true),
      evidenceDocumentIds: evidence(raw['evidenceDocumentIds'], `Material ${index + 1} evidence`),
    }];
  });
  const transportation = recordList(body['transportation'], 'Transportation').flatMap((raw, index) => {
    const rowEvidence = raw['evidenceDocumentIds'];
    const hasEvidence = Array.isArray(rowEvidence) && rowEvidence.length > 0;
    if (!raw['origin'] && !raw['destination'] && !raw['distanceKm'] && !raw['cargoTonnes'] &&
      (!raw['trips'] || raw['trips'] === 1) && !raw['vehicleType'] && !hasEvidence) return [];
    const modeValue = raw['mode'];
    if (!isTransportMode(modeValue)) {
      throw new InputValidationError(`Transport ${index + 1} mode must be ROAD, RAIL, AIR or SEA.`);
    }
    const trips = positive(raw['trips'], `Transport ${index + 1} trips`);
    return [{
      mode: modeValue,
      origin: text(raw['origin'], `Transport ${index + 1} origin`, 200),
      destination: text(raw['destination'], `Transport ${index + 1} destination`, 200),
      vehicleType: text(raw['vehicleType'], `Transport ${index + 1} mode detail`, 120, true),
      distanceKm: positive(raw['distanceKm'], `Transport ${index + 1} distance`),
      cargoTonnes: positive(raw['cargoTonnes'], `Transport ${index + 1} cargo quantity`),
      trips,
      evidenceDocumentIds: evidence(raw['evidenceDocumentIds'], `Transport ${index + 1} evidence`),
    }];
  });

  const wasteGenerated = nonNegative(waste['generatedQuantity'], 'Total waste generated');
  const recycledWaste = nonNegative(waste['recycledQuantity'], 'Recycled waste');
  const landfilledWaste = nonNegative(waste['landfilledQuantity'], 'Landfilled waste');
  const incineratedWaste = nonNegative(waste['incineratedQuantity'], 'Incinerated waste');
  const otherWaste = nonNegative(waste['otherDisposalQuantity'], 'Other disposal quantity');
  const wasteEntered = [wasteGenerated, recycledWaste, landfilledWaste, incineratedWaste, otherWaste].some((quantity) => quantity > 0) ||
    Boolean(waste['otherDisposalMethod']) || hasEvidence(waste['evidenceDocumentIds']);
  if (wasteEntered && wasteGenerated <= 0) {
    throw new InputValidationError('Total waste generated must be greater than zero when waste details are entered.');
  }
  if (recycledWaste + landfilledWaste + incineratedWaste + otherWaste > wasteGenerated) {
    throw new InputValidationError('Waste disposal quantities cannot exceed total waste generated.');
  }
  if (otherWaste > 0 && !String(waste['otherDisposalMethod'] ?? '').trim()) {
    throw new InputValidationError('Specify the other disposal method when other disposal quantity is greater than zero.');
  }
  const waterQuantity = nonNegative(water['quantity'], 'Water consumed');
  const wastewaterQuantity = water['wastewaterQuantity'] === undefined || water['wastewaterQuantity'] === null
    ? undefined
    : nonNegative(water['wastewaterQuantity'], 'Wastewater quantity');
  const waterEntered = waterQuantity > 0 || wastewaterQuantity !== undefined ||
    Boolean(water['source']) || Boolean(water['wastewaterTreatment']) ||
    hasEvidence(water['evidenceDocumentIds']);
  if (waterEntered && !String(water['source'] ?? '').trim()) {
    throw new InputValidationError('Water source is required when water details are entered.');
  }
  if (wastewaterQuantity !== undefined && wastewaterQuantity > 0 && !String(water['wastewaterTreatment'] ?? '').trim()) {
    throw new InputValidationError('Wastewater treatment method is required when wastewater quantity is entered.');
  }

  return {
    productionBatchId: text(body['productionBatchId'], 'Production batch ID', 120) ?? '',
    reportingPeriodStart: start,
    reportingPeriodEnd: end,
    productionQuantity: positive(body['productionQuantity'], 'Production quantity'),
    productionUnit: text(body['productionUnit'], 'Product unit', 40) ?? '',
    batchSize: body['batchSize'] === undefined || body['batchSize'] === null
      ? undefined
      : positive(body['batchSize'], 'Production batch size'),
    manufacturingLocation: text(body['manufacturingLocation'], 'Manufacturing location', 200) ?? '',
    electricity: {
      quantityKwh: nonNegative(electricity['quantityKwh'], 'Electricity consumed'),
      source,
      renewablePercentage,
      evidenceDocumentIds: evidence(electricity['evidenceDocumentIds'], 'Electricity evidence'),
    },
    fuels,
    materials,
    transportation,
    waste: {
      generatedQuantity: wasteGenerated,
      unit: text(waste['unit'], 'Waste unit', 40) ?? '',
      recycledQuantity: recycledWaste,
      landfilledQuantity: landfilledWaste,
      incineratedQuantity: incineratedWaste,
      otherDisposalQuantity: otherWaste,
      otherDisposalMethod: text(waste['otherDisposalMethod'], 'Other disposal method', 120, true),
      evidenceDocumentIds: evidence(waste['evidenceDocumentIds'], 'Waste evidence'),
    },
    water: {
      quantity: waterQuantity,
      unit: waterUnit,
      source: text(water['source'], 'Water source', 120, true),
      wastewaterTreatment: text(water['wastewaterTreatment'], 'Wastewater treatment', 200, true),
      wastewaterQuantity,
      evidenceDocumentIds: evidence(water['evidenceDocumentIds'], 'Water evidence'),
    },
  };
}

function parseCarbonInput(body: unknown): CarbonAssessmentInput {
  if (!isRecord(body)) throw new InputValidationError('Carbon assessment data must be an object.');

  const optionalText = (value: unknown, name: string, maximum: number): string | undefined => {
    if (value === undefined || value === null || value === '') return undefined;
    if (typeof value !== 'string' || value.trim().length > maximum) {
      throw new InputValidationError(`${name} must be text of at most ${maximum} characters.`);
    }
    return value.trim() || undefined;
  };
  const optionalNumber = (value: unknown, name: string): number | undefined => {
    if (value === undefined || value === null || value === '') return undefined;
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
      throw new InputValidationError(`${name} must be a non-negative number.`);
    }
    return value;
  };
  const optionalDate = (value: unknown, name: string): Date | undefined => {
    if (value === undefined || value === null || value === '') return undefined;
    if (typeof value !== 'string' || !Number.isFinite(new Date(value).getTime())) {
      throw new InputValidationError(`${name} must be a valid date.`);
    }
    return new Date(value);
  };
  const optionalEvidence = (value: unknown, name: string): Types.ObjectId[] => {
    if (value === undefined || value === null) return [];
    if (!Array.isArray(value) || value.some((id) => typeof id !== 'string' || !Types.ObjectId.isValid(id))) {
      throw new InputValidationError(`${name} must contain valid uploaded document identifiers.`);
    }
    return value.map((id) => new Types.ObjectId(id));
  };
  const section = (value: unknown, name: string): JsonRecord => {
    if (value === undefined || value === null) return {};
    if (!isRecord(value)) throw new InputValidationError(`${name} must be an object.`);
    return value;
  };
  const rows = (value: unknown, name: string): JsonRecord[] => recordList(value, name);

  const electricity = section(body['electricity'], 'Electricity');
  const waste = section(body['waste'], 'Waste');
  const water = section(body['water'], 'Water');
  const source = electricity['source'];
  if (source !== undefined && source !== null && source !== '' &&
    source !== 'GRID' && source !== 'RENEWABLE' && source !== 'MIXED') {
    throw new InputValidationError('Electricity source must be GRID, RENEWABLE or MIXED.');
  }
  const waterUnit = water['unit'];
  if (waterUnit !== undefined && waterUnit !== null && waterUnit !== '' && waterUnit !== 'L' && waterUnit !== 'm3') {
    throw new InputValidationError('Water unit must be L or m3.');
  }
  const reportingPeriodStart = optionalDate(body['reportingPeriodStart'], 'Reporting period start');
  const reportingPeriodEnd = optionalDate(body['reportingPeriodEnd'], 'Reporting period end');
  if (reportingPeriodStart && reportingPeriodEnd && reportingPeriodStart > reportingPeriodEnd) {
    throw new InputValidationError('The reporting period start must not follow its end.');
  }
  const renewablePercentage = optionalNumber(electricity['renewablePercentage'], 'Renewable share');
  if (renewablePercentage !== undefined && renewablePercentage > 100) {
    throw new InputValidationError('Renewable share cannot exceed 100.');
  }

  const fuels = rows(body['fuels'], 'Fuels').map((row, index) => ({
    key: optionalText(row['key'], `Fuel ${index + 1} type`, 120),
    quantity: optionalNumber(row['quantity'], `Fuel ${index + 1} quantity`),
    unit: optionalText(row['unit'], `Fuel ${index + 1} unit`, 40),
    evidenceDocumentIds: optionalEvidence(row['evidenceDocumentIds'], `Fuel ${index + 1} evidence`),
  }));
  const materials = rows(body['materials'], 'Materials').map((row, index) => ({
    key: optionalText(row['key'], `Material ${index + 1} name`, 120),
    category: optionalText(row['category'], `Material ${index + 1} category`, 120),
    quantity: optionalNumber(row['quantity'], `Material ${index + 1} quantity`),
    unit: optionalText(row['unit'], `Material ${index + 1} unit`, 40),
    recycledPercentage: optionalNumber(row['recycledPercentage'], `Material ${index + 1} recycled content`),
    supplier: optionalText(row['supplier'], `Material ${index + 1} supplier`, 160),
    evidenceDocumentIds: optionalEvidence(row['evidenceDocumentIds'], `Material ${index + 1} evidence`),
  }));
  if (materials.some((material) => material.recycledPercentage !== undefined && material.recycledPercentage > 100)) {
    throw new InputValidationError('Material recycled content cannot exceed 100.');
  }
  const transportation = rows(body['transportation'], 'Transportation').map((row, index) => {
    const mode = row['mode'];
    if (mode !== undefined && mode !== null && mode !== '' &&
      mode !== 'ROAD' && mode !== 'RAIL' && mode !== 'AIR' && mode !== 'SEA') {
      throw new InputValidationError(`Transport ${index + 1} mode must be ROAD, RAIL, AIR or SEA.`);
    }
    const parsedMode: CarbonAssessmentInput['transportation'][number]['mode'] =
      isTransportMode(mode) ? mode : undefined;
    return {
      mode: parsedMode,
      origin: optionalText(row['origin'], `Transport ${index + 1} origin`, 200),
      destination: optionalText(row['destination'], `Transport ${index + 1} destination`, 200),
      vehicleType: optionalText(row['vehicleType'], `Transport ${index + 1} mode detail`, 120),
      distanceKm: optionalNumber(row['distanceKm'], `Transport ${index + 1} distance`),
      cargoTonnes: optionalNumber(row['cargoTonnes'], `Transport ${index + 1} cargo quantity`),
      trips: optionalNumber(row['trips'], `Transport ${index + 1} trips`),
      evidenceDocumentIds: optionalEvidence(row['evidenceDocumentIds'], `Transport ${index + 1} evidence`),
    };
  });
  const wasteGenerated = optionalNumber(waste['generatedQuantity'], 'Total waste generated');
  const wasteDisposalQuantities = [
    optionalNumber(waste['recycledQuantity'], 'Recycled waste'),
    optionalNumber(waste['landfilledQuantity'], 'Landfilled waste'),
    optionalNumber(waste['incineratedQuantity'], 'Incinerated waste'),
    optionalNumber(waste['otherDisposalQuantity'], 'Other disposal quantity'),
  ];
  if (wasteGenerated !== undefined &&
    wasteDisposalQuantities.reduce<number>((total, quantity) => total + (quantity ?? 0), 0) > wasteGenerated) {
    throw new InputValidationError('Waste disposal quantities cannot exceed total waste generated.');
  }

  return {
    productionBatchId: optionalText(body['productionBatchId'], 'Production batch ID', 120),
    reportingPeriodStart,
    reportingPeriodEnd,
    productionQuantity: optionalNumber(body['productionQuantity'], 'Production quantity'),
    productionUnit: optionalText(body['productionUnit'], 'Product unit', 40),
    batchSize: optionalNumber(body['batchSize'], 'Production batch size'),
    manufacturingLocation: optionalText(body['manufacturingLocation'], 'Manufacturing location', 200),
    electricity: {
      quantityKwh: optionalNumber(electricity['quantityKwh'], 'Electricity consumed'),
      source: source || undefined,
      renewablePercentage,
      evidenceDocumentIds: optionalEvidence(electricity['evidenceDocumentIds'], 'Electricity evidence'),
    },
    fuels,
    materials,
    transportation,
    waste: {
      generatedQuantity: wasteGenerated,
      unit: optionalText(waste['unit'], 'Waste unit', 40),
      recycledQuantity: optionalNumber(waste['recycledQuantity'], 'Recycled waste'),
      landfilledQuantity: optionalNumber(waste['landfilledQuantity'], 'Landfilled waste'),
      incineratedQuantity: optionalNumber(waste['incineratedQuantity'], 'Incinerated waste'),
      otherDisposalQuantity: optionalNumber(waste['otherDisposalQuantity'], 'Other disposal quantity'),
      otherDisposalMethod: optionalText(waste['otherDisposalMethod'], 'Other disposal method', 120),
      evidenceDocumentIds: optionalEvidence(waste['evidenceDocumentIds'], 'Waste evidence'),
    },
    water: {
      quantity: optionalNumber(water['quantity'], 'Water consumed'),
      unit: waterUnit || undefined,
      source: optionalText(water['source'], 'Water source', 120),
      wastewaterTreatment: optionalText(water['wastewaterTreatment'], 'Wastewater treatment', 200),
      wastewaterQuantity: optionalNumber(water['wastewaterQuantity'], 'Wastewater quantity'),
      evidenceDocumentIds: optionalEvidence(water['evidenceDocumentIds'], 'Water evidence'),
    },
  };
}

function parseCarbonDraft(body: unknown): Record<string, unknown> {
  if (!isRecord(body)) throw new InputValidationError('Carbon assessment data must be an object.');
  const rawElectricity = body['electricity'];
  const rawWaste = body['waste'];
  const rawWater = body['water'];
  if (!isRecord(rawElectricity) || !isRecord(rawWaste) || !isRecord(rawWater)) {
    throw new InputValidationError('Electricity, waste and water sections are required.');
  }
  const optionalText = (value: unknown, name: string, maximum = 200): string => {
    if (value === undefined || value === null || value === '') return '';
    if (typeof value !== 'string' || value.trim().length > maximum) {
      throw new InputValidationError(`${name} must be text of at most ${maximum} characters.`);
    }
    return value.trim();
  };
  const optionalNumber = (value: unknown, name: string): number | undefined => {
    if (value === undefined || value === null || value === '') return undefined;
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
      throw new InputValidationError(`${name} must be a non-negative number.`);
    }
    return value;
  };
  const optionalEvidence = (value: unknown, name: string): string[] => {
    if (value === undefined) return [];
    if (!Array.isArray(value) || value.some((id) => typeof id !== 'string' || !Types.ObjectId.isValid(id))) {
      throw new InputValidationError(`${name} must contain valid uploaded document identifiers.`);
    }
    return value;
  };
  const periodStart = optionalText(body['reportingPeriodStart'], 'Reporting period start', 40);
  const periodEnd = optionalText(body['reportingPeriodEnd'], 'Reporting period end', 40);
  const start = periodStart ? new Date(periodStart) : null;
  const end = periodEnd ? new Date(periodEnd) : null;
  if ((start && !Number.isFinite(start.getTime())) || (end && !Number.isFinite(end.getTime()))) {
    throw new InputValidationError('Reporting period dates must be valid.');
  }
  if (start && end && start > end) {
    throw new InputValidationError('The reporting period start must not follow its end.');
  }

  const source = rawElectricity['source'] ?? 'GRID';
  if (source !== 'GRID' && source !== 'RENEWABLE' && source !== 'MIXED') {
    throw new InputValidationError('Electricity source must be GRID, RENEWABLE or MIXED.');
  }
  const renewable = optionalNumber(rawElectricity['renewablePercentage'], 'Renewable share');
  if (renewable !== undefined && renewable > 100) throw new InputValidationError('Renewable share cannot exceed 100.');
  if (renewable !== undefined && source === 'GRID' && renewable !== 0) {
    throw new InputValidationError('Grid electricity must have a renewable share of 0%.');
  }
  if (renewable !== undefined && source === 'RENEWABLE' && renewable !== 100) {
    throw new InputValidationError('Renewable electricity must have a renewable share of 100%.');
  }
  if (renewable !== undefined && source === 'MIXED' && (renewable <= 0 || renewable >= 100)) {
    throw new InputValidationError('Mixed electricity must have a renewable share greater than 0% and less than 100%.');
  }

  const rows = (value: unknown, name: string): JsonRecord[] => recordList(value, name);
  const fuels = rows(body['fuels'], 'Fuels').flatMap((row, index) => {
    const key = optionalText(row['key'], `Fuel ${index + 1} type`, 120);
    const unit = optionalText(row['unit'], `Fuel ${index + 1} unit`, 40);
    const quantity = optionalNumber(row['quantity'], `Fuel ${index + 1} quantity`);
    const evidenceIds = optionalEvidence(row['evidenceDocumentIds'], `Fuel ${index + 1} evidence`);
    if (!key && !unit && (quantity === undefined || quantity === 0) && evidenceIds.length === 0) return [];
    if (!key || !unit || quantity === undefined || quantity <= 0) {
      throw new InputValidationError(`Fuel ${index + 1} requires a type, positive quantity and unit.`);
    }
    return [{ key, unit, quantity, evidenceDocumentIds: evidenceIds }];
  });
  const materials = rows(body['materials'], 'Materials').flatMap((row, index) => {
    const key = optionalText(row['key'], `Material ${index + 1} name`, 120);
    const category = optionalText(row['category'], `Material ${index + 1} category`, 120);
    const unit = optionalText(row['unit'], `Material ${index + 1} unit`, 40);
    const supplier = optionalText(row['supplier'], `Material ${index + 1} supplier`, 160);
    const quantity = optionalNumber(row['quantity'], `Material ${index + 1} quantity`);
    const recycledPercentage = optionalNumber(row['recycledPercentage'], `Material ${index + 1} recycled content`);
    const evidenceIds = optionalEvidence(row['evidenceDocumentIds'], `Material ${index + 1} evidence`);
    if (!key && !category && !unit && !supplier && (quantity === undefined || quantity === 0) &&
      (recycledPercentage === undefined || recycledPercentage === 0) && evidenceIds.length === 0) return [];
    if (!key || !category || !unit || quantity === undefined || quantity <= 0 || recycledPercentage === undefined || recycledPercentage > 100) {
      throw new InputValidationError(`Material ${index + 1} requires a name, category, positive quantity, unit and recycled content from 0 to 100%.`);
    }
    return [{ key, category, unit, quantity, recycledPercentage, supplier, evidenceDocumentIds: evidenceIds }];
  });
  const transportation = rows(body['transportation'], 'Transportation').flatMap((row, index) => {
    const origin = optionalText(row['origin'], `Transport ${index + 1} origin`, 200);
    const destination = optionalText(row['destination'], `Transport ${index + 1} destination`, 200);
    const mode = row['mode'];
    const distanceKm = optionalNumber(row['distanceKm'], `Transport ${index + 1} distance`);
    const cargoTonnes = optionalNumber(row['cargoTonnes'], `Transport ${index + 1} cargo quantity`);
    const trips = optionalNumber(row['trips'], `Transport ${index + 1} trips`);
    const vehicleType = optionalText(row['vehicleType'], `Transport ${index + 1} mode detail`, 120);
    const evidenceIds = optionalEvidence(row['evidenceDocumentIds'], `Transport ${index + 1} evidence`);
    if (!origin && !destination && (distanceKm === undefined || distanceKm === 0) &&
      (cargoTonnes === undefined || cargoTonnes === 0) &&
      (trips === undefined || trips === 1) && !vehicleType && evidenceIds.length === 0) return [];
    if (!origin || !destination || !isTransportMode(mode) || distanceKm === undefined || distanceKm <= 0 ||
      cargoTonnes === undefined || cargoTonnes <= 0 || trips === undefined || trips <= 0) {
      throw new InputValidationError(`Transport ${index + 1} requires origin, destination, mode, positive distance, positive cargo and positive trip count.`);
    }
    return [{ origin, destination, mode, distanceKm, cargoTonnes, trips, vehicleType, evidenceDocumentIds: evidenceIds }];
  });

  const wasteFields = {
    generatedQuantity: optionalNumber(rawWaste['generatedQuantity'], 'Total waste generated') ?? 0,
    unit: optionalText(rawWaste['unit'], 'Waste unit', 40),
    recycledQuantity: optionalNumber(rawWaste['recycledQuantity'], 'Recycled waste') ?? 0,
    landfilledQuantity: optionalNumber(rawWaste['landfilledQuantity'], 'Landfilled waste') ?? 0,
    incineratedQuantity: optionalNumber(rawWaste['incineratedQuantity'], 'Incinerated waste') ?? 0,
    otherDisposalQuantity: optionalNumber(rawWaste['otherDisposalQuantity'], 'Other disposal quantity') ?? 0,
    otherDisposalMethod: optionalText(rawWaste['otherDisposalMethod'], 'Other disposal method', 120),
    evidenceDocumentIds: optionalEvidence(rawWaste['evidenceDocumentIds'], 'Waste evidence'),
  };
  const wasteEntered = [wasteFields.generatedQuantity, wasteFields.recycledQuantity, wasteFields.landfilledQuantity,
    wasteFields.incineratedQuantity, wasteFields.otherDisposalQuantity].some((item) => item > 0) ||
    Boolean(wasteFields.otherDisposalMethod) || wasteFields.evidenceDocumentIds.length > 0;
  if (wasteEntered && wasteFields.generatedQuantity <= 0) {
    throw new InputValidationError('Total waste generated must be greater than zero when waste details are entered.');
  }
  if (wasteFields.recycledQuantity + wasteFields.landfilledQuantity + wasteFields.incineratedQuantity +
    wasteFields.otherDisposalQuantity > wasteFields.generatedQuantity) {
    throw new InputValidationError('Waste disposal quantities cannot exceed total waste generated.');
  }
  if (wasteFields.otherDisposalQuantity > 0 && !wasteFields.otherDisposalMethod) {
    throw new InputValidationError('Specify the other disposal method when other disposal quantity is entered.');
  }

  const waterQuantity = optionalNumber(rawWater['quantity'], 'Water consumed') ?? 0;
  const wastewaterQuantity = optionalNumber(rawWater['wastewaterQuantity'], 'Wastewater quantity');
  const waterSource = optionalText(rawWater['source'], 'Water source', 120);
  const wastewaterTreatment = optionalText(rawWater['wastewaterTreatment'], 'Wastewater treatment', 200);
  const waterUnit = rawWater['unit'] ?? 'L';
  if (waterUnit !== 'L' && waterUnit !== 'm3') throw new InputValidationError('Water unit must be L or m3.');
  const waterEvidence = optionalEvidence(rawWater['evidenceDocumentIds'], 'Water evidence');
  if ((waterQuantity > 0 || wastewaterQuantity !== undefined || wastewaterTreatment || waterEvidence.length > 0) && !waterSource) {
    throw new InputValidationError('Water source is required when water details are entered.');
  }
  if (wastewaterQuantity !== undefined && wastewaterQuantity > 0 && !wastewaterTreatment) {
    throw new InputValidationError('Wastewater treatment method is required when wastewater quantity is entered.');
  }

  const electricityQuantity = optionalNumber(rawElectricity['quantityKwh'], 'Electricity consumed') ?? 0;
  return {
    productionBatchId: optionalText(body['productionBatchId'], 'Production batch ID', 120),
    reportingPeriodStart: periodStart,
    reportingPeriodEnd: periodEnd,
    productionQuantity: optionalNumber(body['productionQuantity'], 'Production quantity'),
    productionUnit: optionalText(body['productionUnit'], 'Product unit', 40),
    batchSize: optionalNumber(body['batchSize'], 'Production batch size'),
    manufacturingLocation: optionalText(body['manufacturingLocation'], 'Manufacturing location', 200),
    electricity: {
      quantityKwh: electricityQuantity,
      source,
      renewablePercentage: renewable ?? 0,
      evidenceDocumentIds: optionalEvidence(rawElectricity['evidenceDocumentIds'], 'Electricity evidence'),
    },
    fuels,
    materials,
    transportation,
    waste: wasteFields,
    water: {
      quantity: waterQuantity,
      unit: waterUnit,
      source: waterSource,
      wastewaterTreatment,
      wastewaterQuantity,
      evidenceDocumentIds: waterEvidence,
    },
  };
}

function assessmentResponse(assessment: (CarbonAssessment & { _id: Types.ObjectId }) | null) {
  if (!assessment) return null;
  return {
    id: assessment._id.toString(),
    productId: assessment.productId.toString(),
    productionBatchId: assessment.productionBatchId,
    reportingPeriodStart: assessment.reportingPeriodStart,
    reportingPeriodEnd: assessment.reportingPeriodEnd,
    productionQuantity: assessment.productionQuantity,
    productionUnit: assessment.productionUnit,
    batchSize: assessment.batchSize,
    manufacturingLocation: assessment.manufacturingLocation,
    electricity: assessment.electricity,
    fuels: assessment.fuels,
    materials: assessment.materials,
    transportation: assessment.transportation,
    waste: assessment.waste,
    water: assessment.water,
    review: assessment.review,
    createdAt: assessment.createdAt,
    updatedAt: assessment.updatedAt,
  };
}

export async function supplierAssessment(request: Request, response: Response): Promise<void> {
  const productId = objectId(request, 'productId', response);
  if (!productId) return;
  const supplierId = request.auth?.userId;
  if (!supplierId) {
    response.status(401).json({ error: { code: 'AUTH_REQUIRED', message: 'Authentication is required.' } });
    return;
  }
  const saved = await getSupplierCarbonAssessment(supplierId, productId);
  response.status(200).json({
    assessment: assessmentResponse(saved.assessment),
    draft: saved.draft,
  });
}

export async function saveSupplierAssessment(request: Request, response: Response): Promise<void> {
  const productId = objectId(request, 'productId', response);
  if (!productId) return;
  const supplierId = request.auth?.userId;
  if (!supplierId) {
    response.status(401).json({ error: { code: 'AUTH_REQUIRED', message: 'Authentication is required.' } });
    return;
  }
  try {
    if (isRecord(request.body) && request.body['saveMode'] === 'DRAFT') {
      const draft = await saveCarbonAssessmentDraft(supplierId, productId, parseCarbonDraft(request.body));
      response.status(200).json({ message: 'Assessment draft saved.', draft: draft?.data ?? null });
      return;
    }
    const assessment = await saveCarbonAssessment(supplierId, productId, parseCarbonInput(request.body));
    response.status(200).json({ assessment: assessmentResponse(assessment) });
  } catch (error) {
    if (error instanceof InputValidationError) {
      invalid(response, error.message);
      return;
    }
    throw error;
  }
}

export async function verifierAssessment(request: Request, response: Response): Promise<void> {
  const productId = objectId(request, 'productId', response);
  if (!productId) return;
  response.status(200).json({ assessment: assessmentResponse(await getVerifierCarbonAssessment(productId)) });
}

export async function reviewAssessment(request: Request, response: Response): Promise<void> {
  const productId = objectId(request, 'productId', response);
  if (!productId) return;
  const body: unknown = request.body;
  if (!isRecord(body)) {
    invalid(response, 'Decision data must be an object.');
    return;
  }
  const status = body['status'];
  if (status !== 'ACCEPTED' && status !== 'REVISION_REQUIRED' && status !== 'REJECTED') {
    invalid(response, 'Decision status must be ACCEPTED, REVISION_REQUIRED or REJECTED.');
    return;
  }
  const remarks = body['remarks'];
  if (typeof remarks !== 'string' || remarks.length > 4000) {
    invalid(response, 'Remarks must be text of at most 4,000 characters.');
    return;
  }
  if (status !== 'ACCEPTED' && !remarks.trim()) {
    invalid(response, 'Remarks are mandatory for revision or rejection decisions.');
    return;
  }
  const verifierId = request.auth?.userId;
  if (!verifierId) {
    response.status(401).json({ error: { code: 'AUTH_REQUIRED', message: 'Authentication is required.' } });
    return;
  }
  response.status(200).json({
    message: 'Carbon assessment decision recorded.',
    assessment: assessmentResponse(await decideCarbonAssessment(
      productId,
      verifierId,
      status as Exclude<CarbonReviewStatus, 'PENDING_REVIEW'>,
      remarks,
    )),
  });
}
