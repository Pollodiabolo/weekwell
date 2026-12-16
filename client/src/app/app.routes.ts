import { Routes } from '@angular/router';
import { App } from './app';
import { WeekReview } from './week-review';

export const routes: Routes = [
  { path: '', component: App, title: 'Weekwell — time tracking' },
  { path: 'review/:week', component: WeekReview, title: 'Week review — Weekwell' },
  { path: '**', redirectTo: '' },
];
