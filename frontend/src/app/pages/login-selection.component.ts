import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { RoleNavigationService } from '../services/role-navigation.service';
import { UserRole } from '../models/role.model';

@Component({
  selector: 'app-login-selection',
  imports: [RouterLink],
  templateUrl: './login-selection.component.html',
  styleUrl: './login-selection.component.scss',
})
export class LoginSelectionComponent {
  protected readonly roles: UserRole[] = ['admin', 'supplier', 'verifier', 'manager'];

  constructor(protected readonly roleNavigation: RoleNavigationService) {}
}
