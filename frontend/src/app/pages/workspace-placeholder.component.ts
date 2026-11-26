import { Component, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { RoleDefinition } from '../models/role.model';
import { RoleNavigationService } from '../services/role-navigation.service';

@Component({
  selector: 'app-workspace-placeholder',
  imports: [RouterLink],
  templateUrl: './workspace-placeholder.component.html',
  styleUrl: './workspace-placeholder.component.scss',
})
export class WorkspacePlaceholderComponent {
  private readonly route = inject(ActivatedRoute);
  protected readonly role: RoleDefinition = inject(RoleNavigationService).getRoleFromRoute(
    this.route.parent?.snapshot.data['role'],
  );
  protected readonly sectionTitle = this.route.snapshot.paramMap
    .get('section')
    ?.split('-')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ') ?? 'Workspace';
}
