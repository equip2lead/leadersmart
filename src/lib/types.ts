// LeaderSmart database types
// Matches the schema in Supabase project oisrzurefglwiaeqedyp

// Role naming lives at two layers:
//   - Legacy: 'senior_pastor' | 'pastor' | 'department_leader' | 'admin'
//   - Current: 'owner' | 'admin_pastor' | 'department_head' | 'fire_kids_coordinator'
// The DB enum carries all eight values during Phase 2 transition. Every
// existing user was migrated to a current-name value; the legacy names
// remain in the enum only so a rollback path exists (dropped in a later
// cleanup migration). Auth checks group both via ADMIN_ROLES etc. in
// src/lib/roles.ts — do not gate on individual role strings elsewhere.
export type UserRole =
  | 'owner'
  | 'admin_pastor'
  | 'department_head'
  | 'fire_kids_coordinator'
  | 'senior_pastor'
  | 'pastor'
  | 'department_leader'
  | 'admin';
export type AppLanguage = 'en' | 'fr';
export type AssignmentStatus = 'upcoming' | 'active' | 'completed';
export type ScheduleStatus = 'draft' | 'published';
export type ConfirmationResponse = 'pending' | 'yes' | 'no';
export type CheckinStatus = 'active' | 'picked_up' | 'emergency';
export type MessageDirection = 'inbound' | 'outbound';
export type MessageStatus = 'queued' | 'sent' | 'delivered' | 'read' | 'failed';
export type OverallRecommendation = 'excellent' | 'good' | 'needs_improvement';
export type TaskCategory =
  | 'leadership'
  | 'senior_leadership'
  | 'department_oversight'
  | 'spiritual_followup'
  | 'communication'
  | 'service_organization'
  | 'evangelism'
  | 'report_clarity';

// Churches and ministries share one table and one wizard; this decides
// which vocabulary and which steps a tenant sees. Column added in Phase 2,
// defaults to 'church' so pre-split tenants keep their behaviour.
export type OrganizationType = 'church' | 'ministry';

export interface Church {
  id: string;
  name: string;
  organization_type: OrganizationType;
  country: string | null;
  city: string | null;
  language: AppLanguage;
  timezone: string;
  currency: string;
  logo_url: string | null;
  /** Opt-in for the Rotation module. Meaningful only when organization_type
      is 'church' — a ministry is excluded structurally, whatever this says.
      Read it through canUseRotation() rather than directly, so the two
      conditions are never checked apart. */
  rotation_enabled: boolean;
  /** Set only by the platform (service role); a DB trigger refuses changes
      from tenant sessions. 'suspended' locks every member out via getMe(). */
  status: ChurchStatus;
  suspended_at: string | null;
  suspended_reason: string | null;
  created_at: string;
  updated_at: string;
}

export type ChurchStatus = 'active' | 'suspended';

export interface Branch {
  id: string;
  church_id: string;
  name: string;
  /** ISO 3166-1 alpha-2, matching src/lib/countries.ts. */
  country_code: string;
  city: string | null;
  /** At most one per church — enforced by the branches_hq_uniq index. */
  is_headquarters: boolean;
  coordinator_user_id: string | null;
  created_at: string;
  updated_at: string;
  created_by: string | null;
}

export interface Zone {
  id: string;
  /** Tenancy is reached through the parent branch, which carries church_id. */
  branch_id: string;
  name: string;
  coordinator_user_id: string | null;
  created_at: string;
  updated_at: string;
  created_by: string | null;
}

/** Fixed 5-level development programme; current_level is CHECKed 1..5. */
export const LEADER_LEVELS = [1, 2, 3, 4, 5] as const;
export const MAX_LEADER_LEVEL = 5;

export interface LeaderDevelopment {
  id: string;
  church_id: string;
  user_id: string;
  current_level: number;
  started_at: string;
  last_level_change_at: string;
  /** Soft removal — the row stays for history. */
  is_active: boolean;
  notes: string | null;
  created_at: string;
  updated_at: string;
  created_by: string | null;
}

export type MaterialType = 'book' | 'course' | 'video' | 'article' | 'other';
export const MATERIAL_TYPES: MaterialType[] = [
  'book',
  'course',
  'video',
  'article',
  'other',
];

export type RequirementType = 'competency' | 'material' | 'milestone';
export type ProgressStatus = 'not_started' | 'in_progress' | 'completed';
export const PROGRESS_STATUSES: ProgressStatus[] = [
  'not_started',
  'in_progress',
  'completed',
];

export interface LevelDefinition {
  id: string;
  church_id: string;
  level: number;
  title: string;
  description: string | null;
  /** French translations. Null for content an org wrote itself — only the
      seeded defaults ship with both languages. */
  title_fr: string | null;
  description_fr: string | null;
  created_at: string;
  updated_at: string;
}

export interface LevelCompetency {
  id: string;
  level_definition_id: string;
  name: string;
  description: string | null;
  name_fr: string | null;
  description_fr: string | null;
  sort_order: number;
  created_at: string;
}

export interface LevelMaterial {
  id: string;
  level_definition_id: string;
  title: string;
  title_fr: string | null;
  description_fr: string | null;
  material_type: MaterialType;
  url: string | null;
  description: string | null;
  sort_order: number;
  created_at: string;
  /** Maintained by the set_updated_at trigger — never write it from app code. */
  updated_at: string;
  // Lessons that live in the app rather than behind `url`. has_lesson is what
  // the UI branches on — lesson_content can be non-null on a material that is
  // still being drafted, so the boolean is the switch, not the text.
  has_lesson: boolean;
  lesson_content: string | null;
  lesson_content_fr: string | null;
  assignment_prompt: string | null;
  assignment_prompt_fr: string | null;
  /** Structured lesson body. NULL means this lesson is unstructured and
      renders from lesson_content. Parse with parseLessonBlocks() rather than
      casting — see src/lib/lesson-blocks.ts. */
  lesson_body_blocks: unknown;
  lesson_body_blocks_fr: unknown;
}

export interface LevelMilestone {
  id: string;
  level_definition_id: string;
  name: string;
  description: string | null;
  name_fr: string | null;
  description_fr: string | null;
  sort_order: number;
  created_at: string;
}

export interface LeaderProgress {
  id: string;
  leader_development_id: string;
  requirement_type: RequirementType;
  /** Polymorphic — points at a competency, material or milestone, so it
      carries no FK. AFTER DELETE triggers on those tables clean up. */
  requirement_id: string;
  status: ProgressStatus;
  completed_at: string | null;
  notes: string | null;
  updated_at: string;
  updated_by: string | null;
}

// Not to be confused with AssignmentStatus above, which is the lifecycle of a
// pastoral assignment. This one is the state of a leader's written submission.
export type AssignmentResponseStatus = 'draft' | 'submitted' | 'reviewed';

/** A leader's written answer to a lesson's assignment prompt. Unlike
    LeaderProgress this is a real FK on both sides, so deletes cascade and
    no trigger is needed.

    Versioned: a lesson accumulates rows, and the highest version is the
    current one. Submitted and reviewed rows are frozen — RLS lets the author
    edit only while status is 'draft' — so editing after submission means
    inserting version + 1, never rewriting history. At most one 'draft' row
    per (leader, material) exists at a time. */
export interface AssignmentResponse {
  id: string;
  leader_development_id: string;
  material_id: string;
  response_text: string;
  status: AssignmentResponseStatus;
  /** Monotonic per (leader, material), starting at 1. */
  version: number;
  reviewer_comment: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  submitted_at: string;
  updated_at: string;
}

/** One self-rating event. Append-only: the table has no UPDATE policy, so a
    corrected score is a new row and the old one survives. Keyed on user_id
    rather than leader_development_id so history outlives a leader leaving and
    rejoining the pipeline.

    scorecard_key is a ScorecardBlock id; item_key is an item id within it. */
export interface UserPillarScore {
  id: string;
  user_id: string;
  material_id: string;
  scorecard_key: string;
  item_key: string;
  /** 1–10, CHECK-constrained in the database. */
  score: number;
  created_at: string;
}

export type ReportStatus = 'draft' | 'submitted' | 'approved' | 'needs_review';

/** The five narrative sections of a branch's monthly report. Deliberately
    about execution and coordination — not congregation attendance or
    giving, which is ChurchSmart's domain. */
export const REPORT_SECTIONS = [
  'activities',
  'leadership_updates',
  'wins',
  'challenges',
  'prayer_requests',
] as const;
export type ReportSection = (typeof REPORT_SECTIONS)[number];

export const REPORT_SECTION_MAX = 2000;
export const REPORT_SECTION_WARN = 1800;

export interface BranchReport {
  id: string;
  branch_id: string;
  /** First day of the reported month, e.g. 2026-09-01. */
  report_month: string;
  status: ReportStatus;
  activities: string | null;
  leadership_updates: string | null;
  wins: string | null;
  challenges: string | null;
  prayer_requests: string | null;
  reviewer_comment: string | null;
  submitted_at: string | null;
  reviewed_at: string | null;
  reviewed_by: string | null;
  created_at: string;
  updated_at: string;
  created_by: string | null;
}

// ─────────────────────────────────────────────────────────────
// Rotation module (Phase 1 foundation). Church-mode feature: the tables
// exist for every tenant, but nothing surfaces them for ministries.
// Names follow the spec §5 verbatim so later phases line up.
// ─────────────────────────────────────────────────────────────

export type ServingGroup = 'A' | 'B' | 'C' | 'D' | 'E';

/** The weekly rotation. These four take their turn in order, one per Sunday.
    E is deliberately absent — it is not a fifth slot in the cycle. */
export const ROTATION_GROUPS: ServingGroup[] = ['A', 'B', 'C', 'D'];

/** The fifth-Sunday group. On a month's fifth Sunday, E serves and A-D rest,
    which is why a volunteer can hold E alongside a rotation group without the
    two ever colliding on one date. */
export const FIFTH_SUNDAY_GROUP: ServingGroup = 'E';

export const SERVING_GROUPS: ServingGroup[] = [...ROTATION_GROUPS, FIFTH_SUNDAY_GROUP];

export type VolunteerStatus = 'active' | 'paused' | 'inactive';

export type RotationAssignmentStatus =
  | 'scheduled'
  | 'confirmed'
  | 'declined'
  | 'no_response'
  | 'showed_up'
  | 'no_show'
  | 'excused';

export type CoreTeamTermStatus = 'active' | 'completed' | 'withdrawn';

export type FireKidsScreeningStatus =
  | 'interested'
  | 'application_submitted'
  | 'background_check_pending'
  | 'references_pending'
  | 'training_scheduled'
  | 'training_completed'
  | 'approved'
  | 'declined';

// rotation_schedules.status reuses the pre-existing schedule_status enum
// — same two values, already used by the department `schedules` table, so
// the guarded CREATE TYPE reused it rather than adding a near-duplicate.
// ScheduleStatus is therefore already declared above.

export interface Volunteer {
  id: string;
  church_id: string;
  /** Null for the majority — most volunteers have no LeaderSmart login. */
  user_id: string | null;
  full_name: string;
  whatsapp_phone: string;
  email: string | null;
  serving_group: ServingGroup;
  status: VolunteerStatus;
  willing_stations: string[];
  excluded_stations: string[];
  /** Powers the /me/[token] personal view in Phase 2. */
  personal_url_token: string;
  joined_at: string;
  /** Internal; never shown to the volunteer. */
  notes: string | null;
  /** TRUE only for deliberately seeded fixtures, so they can be purged
      exactly rather than by matching names. Real sign-ups never set it. */
  is_test_data: boolean;
  created_at: string;
  updated_at: string;
}

export interface RotationStation {
  id: string;
  church_id: string;
  name: string;
  department_id: string | null;
  is_fire_kids: boolean;
  requires_core: boolean;
  min_volunteers: number;
  display_order: number;
  is_active: boolean;
  created_at: string;
}

export interface VolunteerStationPreference {
  id: string;
  volunteer_id: string;
  station_id: string;
  is_excluded: boolean;
  created_at: string;
}

export interface RotationSchedule {
  id: string;
  church_id: string;
  service_date: string;
  status: ScheduleStatus;
  published_at: string | null;
  published_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface RotationAssignment {
  id: string;
  church_id: string;
  volunteer_id: string | null;
  station_id: string;
  schedule_id: string | null;
  service_date: string;
  service_time: string | null;
  call_time: string | null;
  status: RotationAssignmentStatus;
  is_core_team: boolean;
  is_published: boolean;
  published_at: string | null;
  confirmed_at: string | null;
  declined_reason: string | null;
  attended_at: string | null;
  /** Set when this row replaces another — a swap. */
  substitute_for_id: string | null;
  /** Why this assignment is unusual — set for substitutes, null for a normal
      rostering. Free text rather than a flag, because "why is this odd" is the
      question it will actually be asked. */
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface CoreTeamTerm {
  id: string;
  church_id: string;
  volunteer_id: string;
  department_id: string;
  term_start_date: string;
  term_end_date: string;
  serves_per_month: number;
  status: CoreTeamTermStatus;
  training_completed_at: string | null;
  approved_by_user_id: string | null;
  approved_at: string | null;
  notes: string | null;
  created_at: string;
}

/** Restricted: readable only by owner, admin_pastor, or a holder of the
    fire_kids_coordinator role. Enforced by RLS, not by this type. */
export interface FireKidsScreening {
  id: string;
  church_id: string;
  volunteer_id: string;
  status: FireKidsScreeningStatus;
  application_submitted_at: string | null;
  background_check_status: string | null;
  background_check_completed_at: string | null;
  reference_1_name: string | null;
  reference_1_phone: string | null;
  reference_1_checked_at: string | null;
  reference_2_name: string | null;
  reference_2_phone: string | null;
  reference_2_checked_at: string | null;
  training_session_date: string | null;
  training_completed_at: string | null;
  approved_by_user_id: string | null;
  approved_at: string | null;
  declined_reason: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface RotationConfig {
  church_id: string;
  groups_enabled: boolean;
  fifth_sunday_all_serve: boolean;
  reminder_days_before: number;
  confirmation_reminder_days: number;
  auto_assign_no_preference: boolean;
  whatsapp_send_day: string;
  core_team_cadence: string;
  group_balance_threshold_pct: number;
  senior_pastor_approves_firekids: boolean;
  volunteers_see_teammates: boolean;
  no_response_default: string;
  church_slug: string | null;
  created_at: string;
  updated_at: string;
}

/** One Sunday that belongs to Group E, for one church.

    Stored rather than computed because a church may exempt a particular fifth
    Sunday (a conference weekend, say) without discarding the whole year plan —
    that is what is_active is for. */
export interface FifthSundayDate {
  id: string;
  church_id: string;
  /** DATE — 'YYYY-MM-DD'. */
  service_date: string;
  /** Denormalised from service_date so the year filter is an index lookup. */
  year: number;
  is_active: boolean;
  created_at: string;
}

/** A volunteer's membership in one group.

    volunteers.serving_group is still the primary group and is NOT NULL; this
    table is what makes "in A and also in E" expressible, which one column
    cannot say. Both are written together on sign-up. */
export interface VolunteerGroupMembership {
  id: string;
  church_id: string;
  volunteer_id: string;
  serving_group: ServingGroup;
  joined_at: string;
}

/** Append-only. RLS refuses UPDATE and DELETE for everyone. */
export interface RotationHistoryLog {
  id: string;
  church_id: string;
  assignment_id: string | null;
  volunteer_id: string | null;
  event_type: string;
  from_value: string | null;
  to_value: string | null;
  actor_user_id: string | null;
  note: string | null;
  created_at: string;
}

export interface ChurchService {
  id: string;
  church_id: string;
  name: string;
  /** 0 = Sunday … 6 = Saturday, matching JS getDay(). */
  day_of_week: number;
  /** Postgres `time`, returned as HH:MM:SS. */
  start_time: string;
  volunteer_arrival_offset_minutes: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  created_by: string | null;
}

export interface User {
  id: string;
  church_id: string;
  full_name: string;
  email: string;
  phone: string | null;
  photo_url: string | null;
  role: UserRole;
  /** Rotation group A-D. Null for users who don't serve on rotation —
      Principle 5 allows any role, including owner, to have one. */
  serving_group: ServingGroup | null;
  preferred_language: AppLanguage;
  is_active: boolean;
  last_login_at: string | null;
  // Set once the owner finishes (or skips through) the setup wizard.
  // Null for everyone else — invited users never enter the wizard.
  onboarding_completed_at: string | null;
  created_at: string;
  updated_at: string;
}

// ── WhatsApp ────────────────────────────────────────────────────────────
// Per-tenant sending credentials and a delivery log. The token is never
// carried in a payload that reaches a browser — see src/lib/whatsapp/factory.ts,
// which is the only module that reads it.

export type WhatsAppProviderKey = 'wamatas' | 'genuka' | 'meta_cloud';

export interface ChurchWhatsAppConfig {
  church_id: string;
  provider: WhatsAppProviderKey;
  /** Only ever set TRUE by a successful test send: having credentials is not
      evidence they work. */
  is_enabled: boolean;
  wamatas_access_token: string | null;
  wamatas_instance_id: string | null;
  last_test_sent_at: string | null;
  last_test_status: string | null;
  created_at: string;
  updated_at: string;
  updated_by: string | null;
}

export type WhatsAppSendStatus = 'sent' | 'failed';

/** Append-only: the table has no INSERT, UPDATE or DELETE policy, so rows come
    from the service role inside server actions and cannot be revised after. */
export interface WhatsAppSendLog {
  id: string;
  church_id: string;
  volunteer_id: string | null;
  user_id: string | null;
  purpose: string;
  phone: string;
  message_preview: string | null;
  provider: string;
  provider_message_id: string | null;
  status: WhatsAppSendStatus;
  /** On a failure, the provider's reason. On a success, a warning about the
      send when there is one — currently only a missing message id. */
  error_message: string | null;
  /** The provider's unmodified response body, kept so a disagreement between
      what was recorded and what happened can be settled from evidence. */
  raw_response: unknown;
  created_at: string;
}

// ── Events ──────────────────────────────────────────────────────────────
// Phase 1 records what the team executed, not who attended: no attendance
// counts, no offerings, no ticketing. One row per occurrence — recurrence is
// not modelled.

export type EventStatus = 'draft' | 'published' | 'completed' | 'cancelled';
export const EVENT_STATUSES: EventStatus[] = [
  'draft',
  'published',
  'completed',
  'cancelled',
];

export interface Event {
  id: string;
  church_id: string;
  /** Ministry-side scope. Mutually exclusive with department_id — the
      events_scope_is_one_of CHECK enforces it, not the UI. */
  branch_id: string | null;
  /** Church-side scope. See branch_id. */
  department_id: string | null;
  title: string;
  /** A vocabulary key, not an enum: which values are offered depends on the
      tenant's organization_type. See src/lib/vocabulary.ts. */
  event_type: string;
  /** DATE — 'YYYY-MM-DD', no timezone. */
  event_date: string;
  /** TIME — 'HH:MM:SS', no date and no zone. */
  start_time: string | null;
  end_time: string | null;
  location: string | null;
  description: string | null;
  coordinator_user_id: string | null;
  status: EventStatus;
  /** How it actually went. Only meaningful once status is 'completed'. */
  post_event_notes: string | null;
  completed_at: string | null;
  cancelled_at: string | null;
  created_at: string;
  /** Maintained by the events_set_updated_at trigger — never written by app code. */
  updated_at: string;
  created_by: string | null;
}

export interface Department {
  id: string;
  church_id: string;
  name: string;
  icon: string | null;
  description: string | null;
  leader_user_id: string | null;
  is_active: boolean;
  display_order: number;
  created_at: string;
  updated_at: string;
}

export interface TeamMember {
  id: string;
  department_id: string;
  full_name: string;
  phone: string;
  photo_url: string | null;
  role_in_team: string | null;
  joined_date: string;
  is_active: boolean;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface PastorAssignment {
  id: string;
  church_id: string;
  pastor_user_id: string;
  assignment_month: string;
  status: AssignmentStatus;
  handover_to_user_id: string | null;
  handover_acknowledged_at: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface SundayChecklist {
  id: string;
  pastor_assignment_id: string;
  service_date: string;
  items_checked: Record<string, boolean>;
  attendance_count: number | null;
  new_visitors_count: number | null;
  offering_total: number | null;
  issues_text: string | null;
  photo_urls: string[];
  is_draft: boolean;
  submitted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface WeeklyExecutionTask {
  id: string;
  pastor_assignment_id: string;
  week_number: number;
  task_text: string;
  task_description: string | null;
  category: TaskCategory;
  is_complete: boolean;
  completed_at: string | null;
  notes: string | null;
  display_order: number;
  created_at: string;
  updated_at: string;
}

export interface MonthlyReport {
  id: string;
  pastor_assignment_id: string;
  criterion_1_data: Record<string, unknown>;
  criterion_2_data: Record<string, unknown>;
  criterion_3_data: Record<string, unknown>;
  criterion_4_data: Record<string, unknown>;
  criterion_5_data: Record<string, unknown>;
  criterion_6_data: Record<string, unknown>;
  criterion_7_data: Record<string, unknown>;
  criterion_8_data: Record<string, unknown>;
  financial_summary: Record<string, unknown>;
  recommendations: string | null;
  handover_notes: string | null;
  supporting_documents: string[];
  is_draft: boolean;
  submitted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Evaluation {
  id: string;
  pastor_assignment_id: string;
  evaluator_user_id: string;
  ratings: Record<string, number>;
  criterion_comments: Record<string, string>;
  strengths_text: string | null;
  development_areas_text: string | null;
  action_plan_text: string | null;
  overall_score: number | null;
  overall_recommendation: OverallRecommendation | null;
  signed_at: string | null;
  created_at: string;
  updated_at: string;
}
