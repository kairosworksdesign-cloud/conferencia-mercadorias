import { Preferences } from "@capacitor/preferences";

// Small wrapper so the rest of the app can keep using the same
// get/set shape it used with the artifact's built-in storage.
export const storage = {
  async get(key) {
    const { value } = await Preferences.get({ key });
    return value != null ? { key, value } : null;
  },
  async set(key, value) {
    await Preferences.set({ key, value });
    return { key, value };
  },
  async delete(key) {
    await Preferences.remove({ key });
    return { key, deleted: true };
  },
};
