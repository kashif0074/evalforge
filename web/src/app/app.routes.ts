
import { Routes } from '@angular/router';
import { authGuard, guestGuard } from './core/auth.guard';
import { DatasetsPage } from './pages/datasets/datasets';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./layouts/public-layout/public-layout').then(
        (m) => m.PublicLayout
      ),
    children: [
      {
        path: '',
        pathMatch: 'full',
        loadComponent: () =>
          import('./pages/home/home').then((m) => m.Home),
      },
      {
        path: 'login',
        canActivate: [guestGuard],
        loadComponent: () =>
          import('./pages/login/login').then((m) => m.Login),
      },
      {
        path: 'register',
        canActivate: [guestGuard],
        loadComponent: () =>
          import('./pages/register/register').then((m) => m.Register),
      },
    ],
  },

  {
    path: 'app',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./layouts/dashboard-layout/dashboard-layout').then(
        (m) => m.DashboardLayout
      ),
    children: [
      {
        path: '',
        pathMatch: 'full',
        redirectTo: 'dashboard',
      },
      {
        path: 'dashboard',
        loadComponent: () =>
          import('./pages/dashboard/dashboard').then(
            (m) => m.Dashboard
          ),
      },
      {
        path: 'datasets',
        component: DatasetsPage,
      },
      {
        path: 'runs',
        loadComponent: () =>
          import('./pages/runs/runs').then((m) => m.RunsPage),
      },
      {
        path: 'api-keys',
        loadComponent: () =>
          import('./pages/api-keys/api-keys').then(
            (m) => m.ApiKeys
          ),
      },
    ],
  },

  {
    path: '**',
    loadComponent: () =>
      import('./pages/not-found/not-found').then((m) => m.NotFound),
  },
  {
  path: 'security',
  loadComponent: () => import('./pages/security/security').then((m) => m.Security),
},
];