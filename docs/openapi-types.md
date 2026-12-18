# Public API types and the vendored spec

`openapi/openapi.bundled.yaml` is a verbatim copy of `openapi.bundled.yaml`
from the private `Arc-pay/openapi` repository; `openapi/SOURCE` names the
commit it came from. Two files are generated from it and committed:

- `tests/types/generated/openapi.ts` (openapi-typescript, then Prettier with
  the frontend workspace options). It lives outside `src/`, so it is not part
  of the published bundles or declarations, and the frontend workspace `knip`
  and `prettier --check` accept it.
- `go/internal/apispec/openapi.gen.go` (oapi-codegen, types only), in a
  separate Go module so the SDK module keeps no dependencies.

The hand-written SDK types stay the public API. Contract tests keep them inside
the spec:

- `tests/types/openapi-contract.ts` (run by `pnpm typecheck`): every request
  body the SDK builds is a valid body of the operation it calls, every response
  body the spec allows is readable through the SDK type, and no SDK type names
  a field the spec does not define.
- `go/internal/apispec/contract_test.go`: the same field and JSON-kind check
  for the Go structs, plus spec-required request fields.

A known disagreement is pinned as drift (`ReadsExcept` in TypeScript, `drift`
in Go). A pinned entry must still disagree, so a fix on either side fails the
test until the entry is removed.

## Commands

```sh
pnpm sync:api                 # copy Arc-pay/openapi@dev (via gh), regenerate
pnpm sync:api --check         # fail if the vendored spec is behind upstream
pnpm sync:api --from ../../../api --ref origin/dev   # from a local checkout
pnpm generate:api             # regenerate both files from the vendored spec
pnpm check:api                # fail if a generated file is stale (CI)
```

PR CI runs `check:api` for TypeScript (quality job) and Go (go job) and the Go
contract test. It cannot read the private upstream repository, so
`sync:api --check` runs locally.
