export type ApiRole = 'admin' | 'editor' | 'applicant' | 'client' | 'volunteer' | 'investor' | 'patron' | 'contributor' | 'donor' | 'user';

export type ApiSiteSettings = {
  organizationName: string;
  seoTitle: string;
  seoDescription: string;
  publicContact: {
    email: string;
    phone: string;
    phoneDisplay: string;
  };
  updatedAt: string | null;
};

export type ApiSiteSettingsUpdate = Partial<Pick<ApiSiteSettings, 'organizationName' | 'seoTitle' | 'seoDescription'>> & {
  publicContact?: Partial<Pick<ApiSiteSettings['publicContact'], 'email' | 'phone'>>;
};

export type ApiUser = {
  id: string;
  role: ApiRole;
  name: string;
  email: string;
  phone: string;
  isActive?: boolean;
  lastLoginAt?: string | null;
  createdAt: string;
};

export type ApiMfaChallenge = { required: true; enrollmentRequired: boolean };
export type ApiAuthSession = { user: ApiUser | null; mfa?: ApiMfaChallenge };
export type ApiLoginResponse = { user: ApiUser; mfa?: never } | { user?: never; mfa: ApiMfaChallenge };
export type ApiMfaStatus = {
  enabled: boolean;
  required: boolean;
  pending: boolean;
  enrollmentRequired: boolean;
  recoveryCodesRemaining: number;
};

export type ApiClientStats = {
  registeredClients: number;
  updatedAt: string;
};

export type ApiNewsItem = {
  id: string;
  title: string;
  slug?: string;
  date: string;
  excerpt: string;
  body?: string;
  tag?: string;
  imageUrl?: string;
  status?: 'draft' | 'published' | 'scheduled';
  publishAt?: string | null;
  version?: number;
  updatedAt?: string;
  hasPublishedVersion?: boolean;
};

export type ApiNewsLike = {
  newsId: string;
  count: number;
  likedByMe: boolean;
};

export type ApiNewsComment = {
  id: string;
  newsId: string;
  parentId: string | null;
  authorId: string;
  authorName: string;
  authorRole: ApiRole;
  body: string;
  createdAt: string;
  updatedAt: string;
  canEdit: boolean;
  canDelete: boolean;
};

export type ApiHomeSlide = {
  id: string;
  title: string;
  subtitle: string;
  imageUrl: string;
  ctaLabel: string;
  ctaHref: string;
  sortOrder: number;
  isActive: boolean;
  version?: number;
  updatedAt?: string;
};

export type ApiHomepageContentItem = {
  id: string;
  contentType: 'section' | 'gallery' | 'config';
  label: string;
  title: string;
  body: string;
  imageUrl: string;
  ctaLabel: string;
  ctaHref: string;
  sortOrder: number;
  isActive: boolean;
  updatedAt: string;
  version?: number;
};

export type ContentEntityType = 'news' | 'slide' | 'homepage';
export type ApiContentRecord = ApiNewsItem | ApiHomeSlide | ApiHomepageContentItem;
export type ApiContentRevision = {
  id: string;
  entityType: ContentEntityType;
  entityId: string;
  version: number;
  createdAt: string;
  author: { id: string; name: string; email: string } | null;
  action: 'baseline' | 'save' | 'restore';
  restoredFromId: string | null;
  data: ApiContentRecord;
};

export type ApiClientRecord = {
  id: string;
  firstName: string;
  lastName: string;
  birthDate: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  targetGroup: string | null;
  program: string;
  institutionalCareHistory?: string | null;
  childhoodBackground?: string | null;
  status: string;
  notes: string | null;
  operationalId: string | null;
  createdAt: string;
};

export type ApiJailbreakBackgroundStats = {
  program: string;
  total: number;
  minPublicSample: number;
  canPublish: boolean;
  institutionalCare: Array<{
    key: string;
    label: string;
    count: number;
    share: number;
  }>;
  childhoodBackground: Array<{
    key: string;
    label: string;
    count: number;
    share: number;
  }>;
  updatedAt: string;
  note: string;
};

export type ApiFormField = {
  key: string;
  label: string;
  rows?: number;
};

export type ApiFormTemplate = {
  id: string;
  formUid?: string;
  formGroup?: string;
  title: string;
  description: string;
  fields: ApiFormField[];
  fileUrl?: string;
  folder?: string;
  sourceNote?: string;
  sizeBytes?: number;
  status?: string;
  isCurrent?: boolean;
  isActive: boolean;
};

export type ApiManagedUser = Required<Pick<ApiUser, 'id' | 'role' | 'name' | 'email' | 'phone' | 'createdAt'>> & {
  isActive: boolean;
  lastLoginAt: string | null;
};

export type ApiMediaFile = {
  id: string;
  title: string;
  fileName: string;
  fileUrl: string;
  mimeType: string;
  fileSize: number;
  category: string;
  altText: string;
  uploadedBy: string | null;
  createdAt: string;
};

export type ApiMediaUpload = {
  fileName: string;
  fileUrl: string;
  mimeType: string;
  fileSize: number;
};

export type ApiClientDocument = {
  id: string;
  clientId: string | null;
  userId: string | null;
  mediaId: string | null;
  title: string;
  documentType: string;
  status: string;
  fileUrl: string;
  notes: string;
  signedAt: string | null;
  createdAt: string;
};

export type ApiNotification = {
  id: string;
  recipientId: string | null;
  title: string;
  body: string;
  tone: string;
  category: string;
  linkHref: string;
  readAt: string | null;
  createdAt: string;
};

export type ApiMaterialOfferType = 'clothing' | 'equipment' | 'books';
export type ApiMaterialOfferStatus = 'new' | 'reviewing' | 'accepted' | 'pickup_planned' | 'received' | 'declined' | 'closed';
export type ApiMaterialOfferTransport = 'donor-delivery' | 'project-pickup' | 'agreement';

export type ApiMaterialOfferPhoto = {
  id: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  url: string;
};

export type ApiMaterialOfferEvent = {
  id: string;
  eventType: string;
  actorId: string | null;
  actorName: string;
  fromStatus: ApiMaterialOfferStatus | null;
  toStatus: ApiMaterialOfferStatus | null;
  note: string;
  metadata: Record<string, unknown>;
  createdAt: string;
};

export type ApiMaterialOffer = {
  id: string;
  offerType: ApiMaterialOfferType;
  donorName: string;
  email: string;
  phone: string;
  itemDescription: string;
  quantity: string;
  locality: string;
  transport: ApiMaterialOfferTransport;
  itemCondition: string;
  note: string;
  status: ApiMaterialOfferStatus;
  adminNote: string;
  reviewedBy: string | null;
  assignedTo: string | null;
  assignedName: string;
  pickupAt: string | null;
  pickupAddress: string;
  consentVersion: string;
  consentAt: string | null;
  retentionUntil: string | null;
  donorNotifiedAt: string | null;
  adminNotifiedAt: string | null;
  anonymizedAt: string | null;
  photos: ApiMaterialOfferPhoto[];
  events: ApiMaterialOfferEvent[];
  createdAt: string;
  updatedAt: string;
};

export type ApiEmailTemplate = {
  key: string;
  displayName: string;
  subjectTemplate: string;
  textTemplate: string;
  htmlTemplate: string;
  isActive: boolean;
  updatedAt: string;
};

export type ApiMaterialOfferPhotoUpload = {
  fileName: string;
  mimeType: string;
  fileSize: number;
  contentBase64: string;
};

export type ApiMaterialOfferSubmission = Pick<
  ApiMaterialOffer,
  'offerType' | 'donorName' | 'email' | 'phone' | 'itemDescription' | 'quantity' | 'locality' | 'transport' | 'itemCondition' | 'note'
> & {
  photos: ApiMaterialOfferPhotoUpload[];
  privacyConsent: boolean;
  website?: string;
};

export type ApiProjectApplicationStatus = 'pending' | 'approved' | 'rejected';
export type ApiProjectApplicationType = 'client' | 'volunteer' | 'investor' | 'patron' | 'contributor' | 'donor';

export type ApiProjectApplication = {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  requestedRole: ApiProjectApplicationType;
  status: ApiProjectApplicationStatus;
  phone: string;
  motivation: string;
  availability: string;
  contribution: string;
  note: string;
  adminNote: string;
  reviewedBy: string | null;
  reviewedAt: string | null;
  createdAt: string;
};

export type ApiPasswordResetRequest = {
  ok: boolean;
  message: string;
  expiresInMinutes?: number;
  resetToken?: string;
  resetUrl?: string;
  emailSent?: boolean;
};

export type ApiAdminPasswordResetResponse = ApiPasswordResetRequest & {
  email: string;
};

export type ApiRegistrationResponse = {
  user: ApiUser;
  pendingVerification?: boolean;
  message?: string;
};

export type ApiFillPdfPayload = {
  fileUrl: string;
  templateId: string;
  formUid?: string;
  templateTitle: string;
  client: Partial<ApiClientRecord>;
  draft: Record<string, string>;
  values?: Record<string, string>;
};

export class ApiRequestError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = status;
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(path, {
    ...options,
    credentials: 'include',
    headers: {
      'content-type': 'application/json',
      ...(options.headers || {})
    }
  });
  const body = (await response.json().catch(() => null)) as T & { error?: string };
  if (!response.ok) {
    throw new ApiRequestError(body?.error || `API request failed: ${response.status}`, response.status);
  }
  return body;
}

export async function getSession() {
  const body = await getAuthSession();
  return body.user;
}

export function getAuthSession() {
  return request<ApiAuthSession>('/api/auth/me', { cache: 'no-store' });
}

export function getMfaStatus() {
  return request<ApiMfaStatus>('/api/auth/mfa/status', { cache: 'no-store' });
}

export function setupMfa() {
  return request<{ secret: string; otpauthUri: string }>('/api/auth/mfa/setup', { method: 'POST', body: '{}' });
}

export function enableMfa(code: string) {
  return request<{ user: ApiUser; recoveryCodes: string[] }>('/api/auth/mfa/enable', { method: 'POST', body: JSON.stringify({ code }) });
}

export function verifyMfa(code: string) {
  return request<{ user: ApiUser }>('/api/auth/mfa/verify', { method: 'POST', body: JSON.stringify({ code }) });
}

export function disableMfa(code: string) {
  return request<{ ok: true }>('/api/auth/mfa/disable', { method: 'POST', body: JSON.stringify({ code }) });
}

export function regenerateMfaRecoveryCodes(code: string) {
  return request<{ recoveryCodes: string[] }>('/api/auth/mfa/recovery-codes', { method: 'POST', body: JSON.stringify({ code }) });
}

export function cancelMfa() {
  return request<{ ok: true }>('/api/auth/mfa/cancel', { method: 'POST', body: '{}' });
}

export async function getClientStats(signal?: AbortSignal) {
  const body = await request<{ stats: ApiClientStats }>('/api/public/client-stats', { cache: 'no-store', signal });
  const stats = body?.stats;
  if (!stats || !Number.isSafeInteger(stats.registeredClients) || stats.registeredClients < 0 ||
      typeof stats.updatedAt !== 'string' || !Number.isFinite(Date.parse(stats.updatedAt))) {
    throw new Error('Aktuální počet klientů není dostupný.');
  }
  return stats;
}

export async function getSiteSettings() {
  const body = await request<{ settings: ApiSiteSettings }>('/api/site-settings');
  return body.settings;
}

export async function getAdminSiteSettings() {
  const body = await request<{ settings: ApiSiteSettings }>('/api/admin/site-settings');
  return body.settings;
}

export async function updateSiteSettings(settings: ApiSiteSettingsUpdate) {
  const body = await request<{ settings: ApiSiteSettings }>('/api/admin/site-settings', {
    method: 'PATCH',
    body: JSON.stringify(settings)
  });
  return body.settings;
}

export async function loginUser(email: string, password: string, role: ApiRole) {
  return request<ApiLoginResponse>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password, role })
  });
}

export async function registerClient(name: string, email: string, phone: string, password: string) {
  return request<ApiRegistrationResponse>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ name, email, phone, password })
  });
}

export async function listMyProjectApplications() {
  const body = await request<{ applications: ApiProjectApplication[] }>('/api/applications/me');
  return body.applications;
}

export async function submitProjectApplication(application: Pick<ApiProjectApplication, 'requestedRole' | 'phone' | 'motivation' | 'availability' | 'contribution' | 'note'>) {
  const body = await request<{ application: ApiProjectApplication }>('/api/applications', {
    method: 'POST',
    body: JSON.stringify(application)
  });
  return body.application;
}

export async function logoutUser() {
  await request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
}

export async function requestPasswordReset(email: string) {
  return request<ApiPasswordResetRequest>('/api/auth/reset', {
    method: 'POST',
    body: JSON.stringify({ email })
  });
}

export async function confirmPasswordReset(token: string, password: string) {
  const body = await request<{ ok: boolean; message: string }>('/api/auth/reset/confirm', {
    method: 'POST',
    body: JSON.stringify({ token, password })
  });
  return body.message;
}

export async function listNews() {
  const body = await request<{ news: ApiNewsItem[] }>('/api/news');
  return body.news;
}

export async function listAdminNews() {
  const body = await request<{ news: ApiNewsItem[] }>('/api/admin/news');
  return body.news;
}

export async function listContentRevisions(entityType: ContentEntityType, entityId: string) {
  const params = new URLSearchParams({ entityType, entityId });
  const body = await request<{ revisions: ApiContentRevision[] }>(`/api/admin/revisions?${params}`);
  return body.revisions;
}

export async function restoreContentRevision(id: string, expected: { version?: number; updatedAt?: string } = {}) {
  return request<{ entityType: ContentEntityType; record: ApiContentRecord }>(`/api/admin/revisions/${encodeURIComponent(id)}/restore`, {
    method: 'POST',
    body: JSON.stringify(expected)
  });
}

export async function saveNews(news: ApiNewsItem) {
  const body = await request<{ news: ApiNewsItem }>('/api/news', {
    method: 'POST',
    body: JSON.stringify(news)
  });
  return body.news;
}

export async function deleteNews(newsId: string) {
  await request<{ ok: boolean; id: string }>(`/api/news/${encodeURIComponent(newsId)}`, {
    method: 'DELETE'
  });
}

export async function listNewsDiscussion() {
  return request<{ likes: ApiNewsLike[]; comments: ApiNewsComment[] }>('/api/news/discussion');
}

export async function toggleNewsLike(newsId: string) {
  const body = await request<{ like: ApiNewsLike }>(`/api/news/${encodeURIComponent(newsId)}/like`, {
    method: 'POST'
  });
  return body.like;
}

export async function addNewsComment(newsId: string, text: string, parentId?: string | null) {
  const body = await request<{ comment: ApiNewsComment }>(`/api/news/${encodeURIComponent(newsId)}/comments`, {
    method: 'POST',
    body: JSON.stringify({ body: text, parentId: parentId || null })
  });
  return body.comment;
}

export async function updateNewsComment(commentId: string, text: string) {
  const body = await request<{ comment: ApiNewsComment }>(`/api/comments/${encodeURIComponent(commentId)}`, {
    method: 'PATCH',
    body: JSON.stringify({ body: text })
  });
  return body.comment;
}

export async function deleteNewsComment(commentId: string) {
  await request<{ ok: boolean; id: string }>(`/api/comments/${encodeURIComponent(commentId)}`, {
    method: 'DELETE'
  });
}

export async function listSlides() {
  const body = await request<{ slides: ApiHomeSlide[] }>('/api/slides');
  return body.slides;
}

export async function saveSlide(slide: ApiHomeSlide) {
  const body = await request<{ slide: ApiHomeSlide }>('/api/slides', {
    method: 'POST',
    body: JSON.stringify(slide)
  });
  return body.slide;
}

export async function listHomepageContent() {
  const body = await request<{ items: ApiHomepageContentItem[] }>('/api/homepage-content');
  return body.items;
}

export async function saveHomepageContent(item: ApiHomepageContentItem) {
  const body = await request<{ item: ApiHomepageContentItem }>('/api/homepage-content', {
    method: 'POST',
    body: JSON.stringify(item)
  });
  return body.item;
}

export async function listClients() {
  const body = await request<{ clients: ApiClientRecord[] }>('/api/clients');
  return body.clients;
}

export async function saveClient(client: Omit<ApiClientRecord, 'createdAt'> & { createdAt?: string }) {
  const body = await request<{ client: ApiClientRecord }>('/api/clients', {
    method: 'POST',
    body: JSON.stringify(client)
  });
  return body.client;
}

export async function getJailbreakBackgroundStats() {
  const body = await request<{ stats: ApiJailbreakBackgroundStats }>('/api/public/jailbreak-background-stats');
  return body.stats;
}

export async function deleteClient(clientId: string) {
  return request<{ ok: boolean; id: string; detachedDocuments: number }>(`/api/clients/${encodeURIComponent(clientId)}`, {
    method: 'DELETE'
  });
}

export async function listFormTemplates() {
  const body = await request<{ templates: ApiFormTemplate[] }>('/api/forms/templates');
  return body.templates;
}

export async function fillFormPdf(payload: ApiFillPdfPayload) {
  const response = await fetch('/api/forms/fill-pdf', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'content-type': 'application/json'
    },
    body: JSON.stringify(payload)
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new ApiRequestError(body?.error || `PDF fill failed: ${response.status}`, response.status);
  }
  const disposition = response.headers.get('content-disposition') || '';
  const fileNameMatch = disposition.match(/filename="([^"]+)"/i);
  return {
    blob: await response.blob(),
    fileName: fileNameMatch?.[1] || 'restart-formular-vyplneno.pdf',
    filledFields: Number(response.headers.get('x-rest-art-filled-fields') || 0)
  };
}

export async function listUsers() {
  const body = await request<{ users: ApiManagedUser[] }>('/api/admin/users');
  return body.users;
}

export async function listProjectApplications() {
  const body = await request<{ applications: ApiProjectApplication[] }>('/api/admin/applications');
  return body.applications;
}

export async function reviewProjectApplication(applicationId: string, status: ApiProjectApplicationStatus, approvedRole: ApiRole, adminNote = '') {
  const body = await request<{ application: ApiProjectApplication; user?: ApiManagedUser }>(`/api/admin/applications/${encodeURIComponent(applicationId)}`, {
    method: 'PATCH',
    body: JSON.stringify({ status, approvedRole, adminNote })
  });
  return body;
}

export async function updateUser(user: Pick<ApiManagedUser, 'id' | 'role' | 'isActive'>) {
  const body = await request<{ user: ApiManagedUser }>(`/api/admin/users/${encodeURIComponent(user.id)}`, {
    method: 'PATCH',
    body: JSON.stringify({ role: user.role, isActive: user.isActive })
  });
  return body.user;
}

export async function resetUserPassword(userId: string) {
  return request<ApiAdminPasswordResetResponse>(`/api/admin/users/${encodeURIComponent(userId)}/reset-password`, {
    method: 'POST'
  });
}

export async function deleteUser(userId: string) {
  await request<{ ok: boolean; id: string }>(`/api/admin/users/${encodeURIComponent(userId)}`, {
    method: 'DELETE'
  });
}

export async function listMedia() {
  const body = await request<{ media: ApiMediaFile[] }>('/api/media');
  return body.media;
}

export async function saveMedia(media: Omit<ApiMediaFile, 'createdAt' | 'uploadedBy'> & { createdAt?: string; uploadedBy?: string | null }) {
  const body = await request<{ media: ApiMediaFile }>('/api/media', {
    method: 'POST',
    body: JSON.stringify(media)
  });
  return body.media;
}

export async function listPublicMedia(category?: string) {
  const search = new URLSearchParams();
  if (category) {
    search.set('category', category);
  }
  const path = search.toString() ? `/api/media/public?${search}` : '/api/media/public';
  const body = await request<{ media: ApiMediaFile[] }>(path);
  return body.media;
}

export async function uploadMediaFile(file: File, category = 'transparency') {
  const body = await request<{ media: ApiMediaUpload }>('/api/media/upload', {
    method: 'POST',
    body: JSON.stringify({
      fileName: file.name,
      mimeType: file.type || 'application/pdf',
      fileSize: file.size,
      contentBase64: (await fileToBase64(file)).replace(/^data:[^,]*,/, ''),
      category
    })
  });
  return body.media;
}

export async function listDocuments() {
  const body = await request<{ documents: ApiClientDocument[] }>('/api/documents');
  return body.documents;
}

export async function saveDocument(document: Omit<ApiClientDocument, 'createdAt'> & { createdAt?: string }) {
  const body = await request<{ document: ApiClientDocument }>('/api/documents', {
    method: 'POST',
    body: JSON.stringify(document)
  });
  return body.document;
}

export async function listNotifications() {
  const body = await request<{ notifications: ApiNotification[] }>('/api/notifications');
  return body.notifications;
}

export async function saveNotification(notification: Omit<ApiNotification, 'createdAt' | 'readAt'> & { createdAt?: string; readAt?: string | null }) {
  const body = await request<{ notification: ApiNotification }>('/api/notifications', {
    method: 'POST',
    body: JSON.stringify(notification)
  });
  return body.notification;
}

export async function markNotificationRead(notificationId: string) {
  await request<{ ok: boolean; id: string }>(`/api/notifications/${encodeURIComponent(notificationId)}/read`, {
    method: 'PATCH'
  });
}

export async function deleteNotification(notificationId: string) {
  await request<{ ok: boolean; id: string }>(`/api/notifications/${encodeURIComponent(notificationId)}`, {
    method: 'DELETE'
  });
}

export async function fileToBase64(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const value = String(reader.result || '');
      resolve(value.includes(',') ? value.slice(value.indexOf(',') + 1) : value);
    };
    reader.onerror = () => reject(reader.error || new Error('Soubor se nepodařilo načíst.'));
    reader.readAsDataURL(file);
  });
}

export async function submitMaterialOffer(offer: ApiMaterialOfferSubmission) {
  const body = await request<{ offer: Pick<ApiMaterialOffer, 'id' | 'status' | 'createdAt'> }>('/api/material-offers', {
    method: 'POST',
    body: JSON.stringify(offer)
  });
  return body.offer;
}

export async function listMaterialOffers() {
  const body = await request<{ offers: ApiMaterialOffer[] }>('/api/admin/material-offers');
  return body.offers;
}

export async function updateMaterialOffer(
  offerId: string,
  update: Pick<ApiMaterialOffer, 'status' | 'adminNote' | 'assignedTo' | 'pickupAt' | 'pickupAddress' | 'retentionUntil'>
) {
  const body = await request<{ offer: ApiMaterialOffer }>(`/api/admin/material-offers/${encodeURIComponent(offerId)}`, {
    method: 'PATCH',
    body: JSON.stringify(update)
  });
  return body.offer;
}

export async function anonymizeMaterialOffer(offerId: string) {
  await request<{ ok: boolean; id: string }>(`/api/admin/material-offers/${encodeURIComponent(offerId)}/anonymize`, {
    method: 'POST'
  });
}

export async function listEmailTemplates() {
  const body = await request<{ templates: ApiEmailTemplate[] }>('/api/admin/email-templates');
  return body.templates;
}

export async function updateEmailTemplate(
  templateKey: string,
  update: Pick<ApiEmailTemplate, 'subjectTemplate' | 'textTemplate' | 'htmlTemplate' | 'isActive'>
) {
  const body = await request<{ template: ApiEmailTemplate }>(
    `/api/admin/email-templates/${encodeURIComponent(templateKey)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(update)
    }
  );
  return body.template;
}
