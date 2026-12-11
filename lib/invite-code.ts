import { randomInt } from "node:crypto";

// No 0/O/1/I so codes are easy to read aloud and type.
const INVITE_ALPHABET =
  "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function generateInviteCode() {
  let code = "";

  for (let index = 0; index < 6; index++) {
    code +=
      INVITE_ALPHABET[
        randomInt(
          0,
          INVITE_ALPHABET.length
        )
      ];
  }

  return code;
}
