# Issue 201: the image build stopped at pnpm's dependency check

## Achieved

- The production image builds over a cached dependency layer from a fresh checkout, and starts from such a build.

## How

- pnpm 11 checks the dependencies before `pnpm run` and `pnpm exec` and installs when it finds them out of date
  (`verifyDepsBeforeRun`, default `install`). In the image that reinstall wants to remove `node_modules`, and stops
  without a TTY.
- The `Dockerfile` sets `pnpm_config_verify_deps_before_run=false` in its base stage. It holds for `pnpm build`,
  `pnpm start:production` and the commands run in the container (the imports, the seed). Nothing changes in the
  repository's pnpm settings, so development keeps the check.

## Tests

- `scripts/check-image-build.sh` (needs Docker; not part of CI): two builds from two checkouts of `HEAD`, the second
  made after the first build and with one extra file, so that `pnpm install` comes from the cache and `pnpm build` runs.
  It then starts the second image against a throwaway PostgreSQL on an internal network and waits for the health check.
  Without the setting the second build fails with `ERR_PNPM_ABORTED_REMOVE_MODULES_DIR_NO_TTY`.

## To learn

- The failure needs a checkout whose files are newer than the cached install. A check that clones both checkouts before
  the first build passes without the fix.

## Follow-ups

- None.
