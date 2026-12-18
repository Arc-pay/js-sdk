// This module holds Go types generated from the vendored public OpenAPI
// spec (openapi/openapi.bundled.yaml at the repository root) and the test that
// keeps the hand-written SDK types of github.com/Arc-pay/js-sdk/go inside that
// spec. It is a separate module so the SDK itself gains no dependency. The
// package comment comes from the generated file.

package apispec

//go:generate go tool oapi-codegen -config oapi-codegen.yaml -o openapi.gen.go ../../../openapi/openapi.bundled.yaml
