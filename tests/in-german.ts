import { german } from "../src/german/index.ts";
import { speak } from "../src/language.ts";

// Imported first, as in the app, it fills all tables of texts in German.
speak("de", german);
