import { Component, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { AuthService } from '../services/auth.service';

type RegistrationRole = 'SUSTAINABILITY_MANAGER' | 'SUPPLIER' | 'THIRD_PARTY_VERIFIER';

const supplierDocuments = [
  'Company registration certificate',
  'GST certificate',
  'Business licence',
  'Sustainability certificate',
];
const verifierDocuments = [
  'Organization registration certificate',
  'Accreditation certificate',
  'Professional qualification',
  'Experience or authorization',
];
const allowedTypes = new Set(['application/pdf', 'image/jpeg', 'image/png']);

@Component({
  selector: 'app-registration-page',
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './registration-page.component.html',
  styleUrl: './registration-page.component.scss',
})
export class RegistrationPageComponent {
  private readonly formBuilder = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  protected notice = '';
  protected isError = false;
  protected submitting = false;
  protected completed = false;
  protected submittedRole: RegistrationRole | null = null;
  protected readonly supplierDocumentCategories = supplierDocuments;
  protected readonly verifierDocumentCategories = verifierDocuments;
  protected readonly registrationForm = this.formBuilder.nonNullable.group({
    role: 'SUPPLIER' as RegistrationRole,
    fullName: '',
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(8), Validators.maxLength(128)]],
    confirmPassword: '',
    phone: '',
    companyName: '',
    registrationNumber: '',
    companyType: '',
    businessAddress: '',
    country: '',
    state: '',
    city: '',
    website: '',
    gstNumber: '',
    businessDescription: '',
    manufacturingDetails: '',
    organizationName: '',
    organizationType: '',
    organizationDescription: '',
    servicesOffered: '',
    areasOfExpertise: '',
    qualifications: '',
    yearsExperience: '',
    accreditationBody: '',
    accreditationNumber: '',
  });
  protected readonly documentsByCategory: Record<string, File[]> = {};

  protected get role(): RegistrationRole {
    return this.registrationForm.controls.role.value;
  }

  protected get isPendingRole(): boolean {
    return this.role !== 'SUSTAINABILITY_MANAGER';
  }

  protected setRole(event: Event): void {
    const value = (event.target as HTMLSelectElement).value as RegistrationRole;
    if (value !== this.role) {
      for (const category of Object.keys(this.documentsByCategory)) delete this.documentsByCategory[category];
    }
    this.registrationForm.controls.role.setValue(value);
    this.registrationForm.controls.role.markAsTouched();
    this.notice = '';
    this.isError = false;
  }

  protected fieldInvalid(name: string): boolean {
    const control = this.registrationForm.get(name);
    return Boolean(control && control.invalid && (control.touched || control.dirty));
  }

  protected onFilesSelected(category: string, event: Event): void {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    input.value = '';
    this.notice = '';
    const currentCount = Object.values(this.documentsByCategory).reduce((sum, items) => sum + items.length, 0);
    const valid: File[] = [];
    for (const file of files) {
      if (!allowedTypes.has(file.type) || !/\.(pdf|jpe?g|png)$/i.test(file.name)) {
        this.isError = true;
        this.notice = `${file.name}: upload a PDF, JPG, JPEG or PNG with a matching file type.`;
      } else if (file.size < 1 || file.size > 5 * 1024 * 1024) {
        this.isError = true;
        this.notice = `${file.name}: each document must be smaller than 5 MB.`;
      } else if (currentCount + valid.length >= 12) {
        this.isError = true;
        this.notice = 'Upload no more than 12 documents.';
        break;
      } else {
        valid.push(file);
      }
    }
    if (valid.length) {
      this.documentsByCategory[category] = [...(this.documentsByCategory[category] ?? []), ...valid];
      this.isError = false;
      this.notice = '';
    }
  }

  protected removeFile(category: string, index: number): void {
    this.documentsByCategory[category]?.splice(index, 1);
    if (this.documentsByCategory[category]?.length === 0) delete this.documentsByCategory[category];
  }

  protected filesFor(category: string): File[] {
    return this.documentsByCategory[category] ?? [];
  }

  protected onSubmit(): void {
    this.notice = '';
    this.isError = false;
    this.registrationForm.markAllAsTouched();
    if (this.submitting) return;
    this.updateRoleValidators();
    this.registrationForm.updateValueAndValidity();
    if (this.registrationForm.invalid) {
      this.isError = true;
      this.notice = 'Review the required fields and correct the highlighted values.';
      return;
    }

    const value = this.registrationForm.getRawValue();
    if (value.password !== value.confirmPassword) {
      this.isError = true;
      this.notice = 'Password and confirmation do not match.';
      return;
    }
    const selectedFiles = Object.entries(this.documentsByCategory).flatMap(([category, files]) =>
      files.map((file) => ({ category, file })),
    );
    if (value.role !== 'SUSTAINABILITY_MANAGER' && selectedFiles.length === 0) {
      this.isError = true;
      this.notice = value.role === 'SUPPLIER'
        ? 'Upload at least one valid company supporting document.'
        : 'Upload at least one valid verification eligibility document.';
      return;
    }

    const body = new FormData();
    body.append('email', value.email.trim());
    body.append('password', value.password);
    body.append('role', value.role);
    if (value.role !== 'SUSTAINABILITY_MANAGER') {
      body.append('fullName', value.fullName.trim());
      const profile = value.role === 'SUPPLIER'
        ? {
            phone: value.phone,
            companyName: value.companyName,
            registrationNumber: value.registrationNumber,
            companyType: value.companyType,
            businessAddress: value.businessAddress,
            country: value.country,
            state: value.state,
            city: value.city,
            website: value.website,
            gstNumber: value.gstNumber,
            businessDescription: value.businessDescription,
            manufacturingDetails: value.manufacturingDetails,
          }
        : {
            phone: value.phone,
            organizationName: value.organizationName,
            organizationType: value.organizationType,
            registrationNumber: value.registrationNumber,
            businessAddress: value.businessAddress,
            country: value.country,
            state: value.state,
            city: value.city,
            website: value.website,
            organizationDescription: value.organizationDescription,
            servicesOffered: value.servicesOffered,
            areasOfExpertise: value.areasOfExpertise,
            qualifications: value.qualifications,
            yearsExperience: Number(value.yearsExperience),
            accreditationBody: value.accreditationBody,
            accreditationNumber: value.accreditationNumber,
          };
      body.append('profile', JSON.stringify(profile));
      body.append('documentCategories', JSON.stringify(selectedFiles.map((item) => item.category)));
      selectedFiles.forEach(({ category, file }) => body.append('documents', file, file.name));
    }

    this.submitting = true;
    this.auth.register(body).subscribe({
      next: (result) => {
        this.completed = true;
        this.submittedRole = value.role;
        this.notice = result.message;
        this.submitting = false;
      },
      error: (error: unknown) => {
        const response = error instanceof HttpErrorResponse ? error : null;
        this.isError = true;
        this.notice =
          response?.error?.error?.message ??
          (response?.status === 0
            ? 'Unable to reach VeriTrace. Check that the backend is running and try again.'
            : 'Registration failed. Please check your information and try again.');
        this.submitting = false;
      },
    });
  }

  private updateRoleValidators(): void {
    const controls = this.registrationForm.controls;
    const manager = this.role === 'SUSTAINABILITY_MANAGER';
    const requiredCommon = manager ? [] : ['fullName', 'phone'];
    const supplier = this.role === 'SUPPLIER';
    const requiredProfile = manager
      ? []
      : supplier
        ? ['companyName', 'registrationNumber', 'companyType', 'businessAddress', 'country', 'state', 'city', 'businessDescription', 'manufacturingDetails']
        : [
            'organizationName', 'organizationType', 'registrationNumber', 'businessAddress',
            'country', 'state', 'city', 'organizationDescription', 'servicesOffered',
            'areasOfExpertise', 'qualifications', 'yearsExperience',
          ];
    for (const name of [...requiredCommon, ...requiredProfile]) {
      controls[name as keyof typeof controls].setValidators(Validators.required);
    }
    const optionalNames = [
      'fullName', 'phone', 'companyName', 'registrationNumber', 'companyType', 'businessAddress',
      'country', 'state', 'city', 'businessDescription', 'manufacturingDetails', 'organizationName', 'organizationType',
      'organizationDescription', 'servicesOffered', 'areasOfExpertise', 'qualifications', 'yearsExperience',
    ].filter((name) => manager || ![...requiredCommon, ...requiredProfile].includes(name));
    for (const name of optionalNames) {
      controls[name as keyof typeof controls].clearValidators();
    }
    for (const control of Object.values(controls)) control.updateValueAndValidity({ emitEvent: false });
  }
}
