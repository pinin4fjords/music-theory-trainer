/** Text as part of an id. The ids it gives are saved with learners' missed questions, so its rules can't change. */
export const slug = (s) => s.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
