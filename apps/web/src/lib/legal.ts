// Who runs the service and the versions of the legal pages. Changing what the
// terms or privacy policy mean needs a new TERMS_VERSION so users accept again.

/** Version of the terms of use and privacy policy accepted together. */
export const TERMS_VERSION = "2026-11-10";
// The date shown on the pages. The language cookie was added to the privacy policy on
// 2026-11-16 without a new TERMS_VERSION: it stores only the chosen language. The
// remembered last account (name, email, provider; on the device only, cleared on
// sign-out) was added on 2026-12-01 the same way: it sends nothing new anywhere.
export const LEGAL_UPDATED = "1 ธันวาคม 2569";
export const LEGAL_UPDATED_EN = "1 December 2026";

// TODO(owner): the data controller's name and a contact address before launch.
export const CONTROLLER = "ผู้พัฒนา rep-right";
export const CONTROLLER_EN = "The developer of rep-right";
export const CONTACT_EMAIL = "";
