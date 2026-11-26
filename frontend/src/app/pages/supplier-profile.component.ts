import { Component, OnInit, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { SupplierApiService } from '../services/supplier-api.service';
import { CompanyProfile } from '../models/supplier.model';
import { supplierErrorMessage } from './supplier-page-utils';

@Component({
  selector: 'app-supplier-profile',
  imports: [ReactiveFormsModule],
  template: `
    <section class="supplier-page">
      <header class="supplier-heading"><div><span class="supplier-eyebrow">COMPANY PROFILE</span><h1>Your company information</h1><p>Keep the organization and contact details associated with your supplier account up to date.</p></div></header>
      @if (error) { <div class="supplier-alert" role="alert">{{ error }}</div> }
      @if (success) { <div class="supplier-alert success" role="status">{{ success }}</div> }
      @if (loading) { <div class="supplier-empty">Loading company profile…</div> } @else {
        <section class="supplier-form-panel">
          <form [formGroup]="form" (ngSubmit)="save()">
            <div class="supplier-form">
              <div class="supplier-field"><label for="companyName">Company name *</label><input id="companyName" formControlName="companyName" autocomplete="organization"></div>
              <div class="supplier-field"><label for="registrationNumber">Registration number</label><input id="registrationNumber" formControlName="registrationNumber"></div>
              <div class="supplier-field"><label for="businessCategory">Business category *</label><input id="businessCategory" formControlName="businessCategory"></div>
              <div class="supplier-field"><label for="website">Website</label><input id="website" type="url" formControlName="website" placeholder="https://example.com"></div>
              <div class="supplier-field full"><label for="description">Company description *</label><textarea id="description" formControlName="description"></textarea></div>
              <div class="supplier-field full"><label for="address">Address *</label><textarea id="address" formControlName="address"></textarea></div>
              <div class="supplier-field"><label for="contactPerson">Contact person *</label><input id="contactPerson" formControlName="contactPerson"></div>
              <div class="supplier-field"><label for="contactEmail">Contact email *</label><input id="contactEmail" type="email" formControlName="contactEmail" autocomplete="email"></div>
              <div class="supplier-field"><label for="contactPhone">Contact phone *</label><input id="contactPhone" type="tel" formControlName="contactPhone" autocomplete="tel"></div>
            </div>
            <div class="supplier-actions" style="margin-top:16px"><button class="supplier-button" type="submit" [disabled]="saving">{{ saving ? 'Saving…' : 'Save company profile' }}</button></div>
          </form>
        </section>
      }
    </section>
  `,
  styleUrl: './supplier-profile.component.scss',
})
export class SupplierProfileComponent implements OnInit {
  private readonly formBuilder = inject(FormBuilder);
  private readonly supplierApi = inject(SupplierApiService);
  protected loading = true;
  protected saving = false;
  protected error = '';
  protected success = '';
  protected readonly form = this.formBuilder.nonNullable.group({
    companyName: ['', [Validators.required, Validators.maxLength(160)]],
    registrationNumber: ['', Validators.maxLength(100)],
    description: ['', [Validators.required, Validators.maxLength(3000)]],
    businessCategory: ['', [Validators.required, Validators.maxLength(100)]],
    address: ['', [Validators.required, Validators.maxLength(500)]],
    contactPerson: ['', [Validators.required, Validators.maxLength(120)]],
    contactEmail: ['', [Validators.required, Validators.email]],
    contactPhone: ['', [Validators.required, Validators.maxLength(50)]],
    website: ['', Validators.maxLength(300)],
  });

  ngOnInit(): void {
    this.supplierApi.getProfile().subscribe({
      next: ({ profile }) => {
        if (profile) this.form.patchValue(profile);
        this.loading = false;
      },
      error: (error: unknown) => { this.error = supplierErrorMessage(error, 'Could not load company profile.'); this.loading = false; },
    });
  }

  protected save(): void {
    this.error = '';
    this.success = '';
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.error = 'Complete all required company profile fields with valid information.';
      return;
    }
    this.saving = true;
    const profile = this.form.getRawValue() as CompanyProfile;
    this.supplierApi.saveProfile(profile).subscribe({
      next: () => { this.success = 'Company profile saved.'; this.saving = false; },
      error: (error: unknown) => { this.error = supplierErrorMessage(error, 'Could not save company profile.'); this.saving = false; },
    });
  }
}
