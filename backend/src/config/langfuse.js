const { NodeSDK } = require('@opentelemetry/sdk-node');
const { LangfuseSpanProcessor } = require('@langfuse/otel');
const { CallbackHandler } = require('@langfuse/langchain');

let sdk = null;
let spanProcessor = null;

/**
 * Returns true when the required Langfuse credentials are configured.
 * Tracing is strictly optional: missing env vars keep tracing disabled.
 */
function isLangfuseEnabled() {
  const publicKey = process.env.LANGFUSE_PUBLIC_KEY?.trim();
  const secretKey = process.env.LANGFUSE_SECRET_KEY?.trim();
  return Boolean(publicKey && secretKey);
}

/**
 * Initializes OpenTelemetry NodeSDK with LangfuseSpanProcessor (batched mode).
 * Idempotent and safe to call when Langfuse env vars are missing.
 *
 * @param {Object} [options={}] - Optional processor overrides (e.g. custom exporter in tests)
 * @returns {boolean} True if tracing is active, false if disabled
 */
function initLangfuseTracing(options = {}) {
  if (!isLangfuseEnabled()) {
    return false;
  }

  if (sdk) {
    return true;
  }

  const baseUrl = process.env.LANGFUSE_BASE_URL?.trim() || undefined;

  spanProcessor = new LangfuseSpanProcessor({
    publicKey: process.env.LANGFUSE_PUBLIC_KEY.trim(),
    secretKey: process.env.LANGFUSE_SECRET_KEY.trim(),
    ...(baseUrl ? { baseUrl } : {}),
    ...options,
  });

  sdk = new NodeSDK({
    spanProcessors: [spanProcessor],
  });

  sdk.start();
  console.log('[Langfuse] ✅ OpenTelemetry tracing initialized (batched mode).');
  return true;
}

/**
 * Creates a LangChain CallbackHandler when Langfuse tracing is enabled,
 * or returns null when tracing is disabled.
 *
 * @param {Object} [params={}] - CallbackHandler params (e.g. { sessionId })
 * @returns {CallbackHandler | null}
 */
function createLangfuseHandler(params = {}) {
  if (!isLangfuseEnabled()) {
    return null;
  }

  if (!sdk) {
    initLangfuseTracing();
  }

  return new CallbackHandler(params);
}

/**
 * Flushes pending spans and shuts down the OpenTelemetry SDK cleanly.
 * Intended for process shutdown (SIGINT / SIGTERM) and test teardown.
 */
async function shutdownLangfuseTracing() {
  if (!sdk && !spanProcessor) {
    return;
  }

  const currentSdk = sdk;
  const currentProcessor = spanProcessor;
  sdk = null;
  spanProcessor = null;

  try {
    if (currentProcessor) {
      await currentProcessor.forceFlush();
    }
    if (currentSdk) {
      await currentSdk.shutdown();
    }
    console.log('[Langfuse] 📤 OpenTelemetry tracing flushed and shut down.');
  } catch (error) {
    console.error(`[Langfuse] ⚠️ Error shutting down tracing: ${error.message}`);
  }
}

module.exports = {
  isLangfuseEnabled,
  initLangfuseTracing,
  createLangfuseHandler,
  shutdownLangfuseTracing,
};
