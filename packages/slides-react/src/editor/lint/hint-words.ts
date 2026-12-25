// A hint is read by assistants too, so it names in brackets the tool that does what it says. A person has the slide in front of them.

/** The hint without the names of tools. */
export const forPeople = (hint: string): string => hint.replace(/ \([^()]*\b[a-z]+_[a-z_]+\b[^()]*\)/g, "");
