/** Whether `value` is a language's code as the web writes them (`da`, `pt-BR`); a word such as "Danish" is somebody's own note. */
export const isLanguageCode = (value: string): boolean => /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8}){0,3}$/.test(value);
