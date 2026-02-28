/**
 * @bashkuna/sandbox-local
 * Thin re-export: delegates to @bashkuna/core/adapters/local (canonical impl).
 * LocalRunner satisfies Runner; LocalProvider keeps the SandboxProvider compat shape.
 */
export { LocalRunner, LocalProvider } from "@bashkuna/core/adapters/local";
