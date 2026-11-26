import { Component, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { RoleDefinition } from '../models/role.model';
import { RoleNavigationService } from '../services/role-navigation.service';

@Component({
  selector: 'app-role-dashboard',
  templateUrl: './role-dashboard.component.html',
  styleUrl: './role-dashboard.component.scss',
})
export class RoleDashboardComponent {
  protected readonly role: RoleDefinition = inject(RoleNavigationService).getRoleFromRoute(
    inject(ActivatedRoute).snapshot.data['role'],
  );
}
