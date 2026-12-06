import { setDefaultAutoSelectFamilyAttemptTimeout } from 'node:net';

/*
 * Imported for its side effect by everything that opens a database connection.
 * Node gives each of a host's IP addresses only 250 ms to answer before trying
 * the next; a far-away database (≈300 ms round trip from Sri Lanka to Neon in
 * us-east-2) then fails with ETIMEDOUT even though it is reachable.
 */
setDefaultAutoSelectFamilyAttemptTimeout(2_000);
