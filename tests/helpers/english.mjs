// Preloaded by `npm test`: the texts are asserted in English, and inside the Gentle Shell desktop app the extension
// follows that app's interface language. Forget the desktop marker so the tests never read the real app settings.
delete process.env.GENTLE_SHELL_INTERACTIVE_HOST;
