/**
 * Public entry point for `@algomotion/a2ui` (ADR 0051).
 *
 * Exports the A2UI v1.0 wire protocol types, action validator, deterministic
 * JSON/JSONL/SVG-data-URI serializers, Basic and `AlgoMotionPlayer` component
 * builders, and stateful/one-shot visualization adapters.
 */
export * from './adapter.ts';
export * from './chrome.ts';
export * from './components.ts';
export * from './protocol.ts';
export * from './serialize.ts';
