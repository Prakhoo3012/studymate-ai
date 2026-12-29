export const USER_ROLES = ['student', 'admin'];

export const DIFFICULTIES = ['beginner', 'intermediate', 'advanced'];

/** Case-insensitive collation used for name uniqueness. */
export const CASE_INSENSITIVE = { locale: 'en', strength: 2 };

/** Lifecycle of an uploaded document through the processing pipeline. */
export const DOCUMENT_STATUSES = ['UPLOADED', 'QUEUED', 'PROCESSING', 'COMPLETED', 'FAILED'];

export const PROCESSING_STAGES = ['queued', 'extracting', 'analyzing_visuals', 'indexing', 'done'];

export const OUTLINE_STATUSES = ['none', 'pending', 'building', 'ready', 'failed'];

export const GENERATION_STATUSES = ['PENDING', 'GENERATING', 'READY', 'FAILED'];

export const DOCUMENT_KINDS = ['pdf', 'pptx'];
