import crypto from "crypto";

// Without 0, O, 1, I and L, so nobody reads a ticket number wrong at the door
const LETTERS = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

/** A ticket number that nobody can guess, like K7QX4MPA. */
export const newCode = () => Array.from({ length: 8 }, () => LETTERS[crypto.randomInt(LETTERS.length)]).join("");
export const cleanCode = (text) => String(text ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
export const showCode = (code) => `${code.slice(0, 4)}-${code.slice(4)}`;
