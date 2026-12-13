// Exit codes of the job (spec 2.5): what Cloud Run (the execution succeeds or fails) and the shell
// (`echo $?`) see.

/** The command did what it was asked to. */
export const EXIT_OK = 0;
/** The command was valid but failed while running (the database is down, a statement failed...). */
export const EXIT_FAILED = 1;
/** Bad usage, invalid input or invalid configuration: nothing was done, fix it and run again. */
export const EXIT_USAGE = 2;
