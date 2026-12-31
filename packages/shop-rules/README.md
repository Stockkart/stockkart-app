# @stockkart/shop-rules

Rules the web app and the shop app both need, as plain TypeScript with no imports: the checks a
stock line must pass before inventory-api will take it, packaging-unit rules, HSN shape, and how
much of a vendor bill is "paid now". Each check returns **codes**, never sentences, so each app
words them in its own strings file.

The web monorepo keeps the same files at `inventory-platform/platform/shop-rules/src`.
`node scripts/rules-parity.mjs` (run from the app repository) fails when the two copies differ;
change the platform copy first, then copy it here byte for byte.

The server is the real authority: every rule here names the Java class it mirrors.
