import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { FrontendApiService } from './frontend-api.service';

describe('FrontendApiService feedback', () => {
  it('sends only the current profile fields, including digestSubscribed', async () => {
    TestBed.configureTestingModule({
      providers: [FrontendApiService, provideHttpClient(), provideHttpClientTesting()],
    });
    const api = TestBed.inject(FrontendApiService);
    const http = TestBed.inject(HttpTestingController);

    const response = firstValueFrom(
      api.updateMe({
        displayName: 'Jane',
        githubUrl: null,
        timezone: 'Europe/Tbilisi',
        digestSubscribed: false,
      }),
    );
    const request = http.expectOne('/api/backend/users/me');

    expect(request.request.method).toBe('PATCH');
    expect(request.request.body).toEqual({
      displayName: 'Jane',
      githubUrl: null,
      timezone: 'Europe/Tbilisi',
      digestSubscribed: false,
    });
    expect(request.request.body).not.toHaveProperty('dailyDigestEnabled');
    expect(request.request.body).not.toHaveProperty('weeklyDigestEnabled');
    request.flush({});
    await response;
    http.verify();
  });

  it('sends the feedback type required by the live API contract', async () => {
    TestBed.configureTestingModule({
      providers: [FrontendApiService, provideHttpClient(), provideHttpClientTesting()],
    });
    const api = TestBed.inject(FrontendApiService);
    const http = TestBed.inject(HttpTestingController);

    const response = firstValueFrom(api.feedback('article-id', 'not_useful'));
    const request = http.expectOne('/api/backend/articles/article-id/feedback');

    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ type: 'not_useful' });
    request.flush({});
    await response;
    http.verify();
  });

  it('uses the live password recovery endpoints and reset payload', async () => {
    TestBed.configureTestingModule({
      providers: [FrontendApiService, provideHttpClient(), provideHttpClientTesting()],
    });
    const api = TestBed.inject(FrontendApiService);
    const http = TestBed.inject(HttpTestingController);

    const forgotResponse = firstValueFrom(api.forgotPassword('jane@example.com'));
    const forgotRequest = http.expectOne('/api/backend/auth/password/forgot');
    expect(forgotRequest.request.method).toBe('POST');
    expect(forgotRequest.request.body).toEqual({ email: 'jane@example.com' });
    forgotRequest.flush({ message: 'If the email exists, a reset link has been sent' });
    await forgotResponse;

    const resetResponse = firstValueFrom(api.resetPassword('reset-token', 'new-password'));
    const resetRequest = http.expectOne('/api/backend/auth/password/reset');
    expect(resetRequest.request.method).toBe('POST');
    expect(resetRequest.request.body).toEqual({
      token: 'reset-token',
      newPassword: 'new-password',
    });
    resetRequest.flush({ message: 'Password reset' });
    await resetResponse;
    http.verify();
  });
});

describe('FrontendApiService public API paths', () => {
  it('uses the public proxy paths without duplicating the backend public prefix', async () => {
    TestBed.configureTestingModule({
      providers: [FrontendApiService, provideHttpClient(), provideHttpClientTesting()],
    });
    const api = TestBed.inject(FrontendApiService);
    const http = TestBed.inject(HttpTestingController);

    const taxonomyResponse = firstValueFrom(api.publicTaxonomy('technology', 2));
    const taxonomyRequest = http.expectOne(
      (request) =>
        request.url === '/api/public/technology-interests' &&
        request.params.get('kind') === 'technology' &&
        request.params.get('page') === '2' &&
        request.params.get('limit') === '100',
    );
    expect(taxonomyRequest.request.url).not.toContain('/public/public/');
    taxonomyRequest.flush({ data: [], meta: { page: 2, totalPages: 2 } });
    await taxonomyResponse;

    const feedResponse = firstValueFrom(api.publicFeed({ page: 3, limit: 25 }));
    const feedRequest = http.expectOne('/api/public/feed?page=3&limit=25');
    feedRequest.flush({ data: [], meta: { page: 3, totalPages: 3 } });
    await feedResponse;

    const statisticsResponse = firstValueFrom(api.pipelineStatistics());
    const statisticsRequest = http.expectOne('/api/public/feed/statistics');
    statisticsRequest.flush({});
    await statisticsResponse;

    http.verify();
  });
});
