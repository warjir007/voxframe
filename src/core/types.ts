// Core domain types, split by domain under ./types/. This barrel keeps
// the historical `core/types` import path working; new code may import
// the domain file directly (types/eye, types/oral, …).
export * from './types/eye';
export * from './types/landmarks';
export * from './types/session';
export * from './types/oral';
export * from './types/body';
