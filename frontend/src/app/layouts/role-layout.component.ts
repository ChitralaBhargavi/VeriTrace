import { Component, inject } from '@angular/core';
import { ActivatedRoute, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { RoleDefinition } from '../models/role.model';
import { RoleNavigationService } from '../services/role-navigation.service';
import { AuthService } from '../services/auth.service';

@Component({
  selector: 'app-role-layout',
  imports: [RouterLink, RouterLinkActive, RouterOutlet],
  templateUrl: './role-layout.component.html',
  styleUrl: './role-layout.component.scss',
})
export class RoleLayoutComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  protected readonly role: RoleDefinition = inject(RoleNavigationService).getRoleFromRoute(
    inject(ActivatedRoute).snapshot.data['role'],
  );

  protected logout(): void {
    this.auth.logout();
    void this.router.navigateByUrl('/login');
  }
}
