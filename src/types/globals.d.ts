/**
 * Jest globals (`describe`, `it`, `expect`) for type checking.
 *
 * Referenced explicitly rather than via tsconfig's `types` array: setting that
 * array disables automatic inclusion of every other `@types` package, which
 * would silently drop React's types along with it.
 */
/// <reference types="jest" />
