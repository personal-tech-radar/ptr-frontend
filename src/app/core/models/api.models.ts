export type TaxonomyKind = 'technology' | 'interest';
export type FeedbackType = 'useful' | 'not_useful';

export interface ApiErrorBody {
  statusCode: number;
  path?: string;
  message: string;
  errorCode?: string;
}

export interface User {
  id: string;
  email: string;
  displayName: string;
  timezone: string | null;
  githubUrl: string | null;
  emailVerifiedAt: string | null;
  onboardingCompletedAt: string | null;
  digestSubscribed?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  user: User;
}

export interface TaxonomyItem {
  id: string;
  kind: TaxonomyKind;
  name: string;
  aliases: string[];
}

export interface UserTaxonomy {
  technologyInterests: TaxonomyItem[];
  onboardingCompletedAt: string | null;
}

export interface SignalItem {
  articleId: string;
  title: string;
  displayHeadline?: string;
  affectedTechnology?: string | null;
  url: string;
  sourceName: string;
  publishedAt: string;
  shortSummary: string;
  whyItMatters?: string | null;
  score?: number;
  saved?: boolean;
  feedback?: FeedbackType | null;
  direction?: 'discover' | 'protect';
  protectContent?: ProtectContent | null;
}

export interface SignalDayGroup {
  date: string;
  articles: SignalItem[];
}

export interface FeedResponse {
  days: SignalDayGroup[];
}

export interface PipelineStatistics {
  period: string;
  activeSources: number;
  articlesCollected: number;
  articlesAnalyzed: number;
  selectedForRadar: number | null;
  candidateSources?: number | null;
}

export interface PublicSignal {
  id: string;
  articleId?: string;
  title: string;
  displayHeadline?: string | null;
  affectedTechnology?: string | null;
  originalUrl: string;
  publicRedirectUrl: string;
  source: unknown;
  author?: unknown;
  publishedAt?: string | null;
  summary?: string | null;
  longSummary?: string | null;
  whyItMatters?: string | null;
  protectContent?: ProtectContent | null;
  technologies: { id: string; name: string }[];
  interests: { id: string; name: string }[];
  /** Personalized action state is present when the API can resolve an authenticated viewer. */
  saved?: boolean;
  feedback?: FeedbackType | null;
}

export interface ProtectContent {
  summary: string;
  evidence: string[];
  actions: string[];
}

export interface PageMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface PublicFeedResponse {
  data: PublicSignal[];
  meta: PageMeta;
}

export interface PreviewFeedResponse {
  data: SignalItem[];
  meta: PipelineStatistics;
  selectedDate?: string | null;
}

export interface InfoPageListItem {
  id: string;
  title: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface EditorJsHeaderBlock {
  id?: string;
  type: 'header';
  data: { text: string; level: number };
}

export interface EditorJsParagraphBlock {
  id?: string;
  type: 'paragraph';
  data: { text: string };
}

export type EditorJsBlock = EditorJsHeaderBlock | EditorJsParagraphBlock;

/** Editor.js 2.x OutputData used by the public info-page API. */
export interface EditorJsDocument {
  time?: number;
  blocks: EditorJsBlock[];
  version?: string;
}

export interface InfoPage extends InfoPageListItem {
  fullText: EditorJsDocument;
}

export interface PublicFilterOption {
  id: string;
  name: string;
}

export interface OnboardingPayload {
  timezone: string;
  technologyInterests: { kind: TaxonomyKind; name: string }[];
}
