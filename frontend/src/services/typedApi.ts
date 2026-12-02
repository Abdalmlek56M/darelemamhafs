import type { paths } from '@dar/api-client'
import { request } from './apiClient'

/**
 * Typed GET over the generated contract (`packages/api-client/src/schema.d.ts`). Only the types of
 * `@dar/api-client` are used (erased at build time), so the frontend gains no runtime dependency;
 * the request still goes through `request`, which keeps the shared error, 401 and header handling.
 * A route appears here once the new host documents its JSON response; the compiler then rejects a
 * wrong path, a missing path parameter, a wrong query name and a misread response field.
 */
type GetOperation<P extends keyof paths> = paths[P] extends { get: infer G } ? G : never

export type GetPath = {
  [P in keyof paths]: GetOperation<P> extends { responses: { 200: { content: { 'application/json': unknown } } } } ? P : never
}[keyof paths]

/**
 * The generated schema writes every .NET number as `number | string` (the server also accepts numbers
 * written as text). The server only ever sends JSON numbers, so a response reads them as `number`.
 */
export type Wire<T> = [T] extends [readonly (infer U)[]]
  ? Wire<U>[]
  : [T] extends [object]
    ? { [K in keyof T]: Wire<T[K]> }
    : [number | string] extends [T]
      ? Exclude<T, string>
      : T

export type GetResponse<P extends GetPath> =
  GetOperation<P> extends { responses: { 200: { content: { 'application/json': infer Body } } } } ? Wire<Body> : never

type ParamGroup<P extends GetPath, K extends 'path' | 'query'> =
  GetOperation<P> extends { parameters: { [Q in K]?: infer V } } ? Exclude<V, undefined> : never

export type GetOptions<P extends GetPath> = {
  path?: ParamGroup<P, 'path'>
  query?: ParamGroup<P, 'query'>
}

/** `/api/v1/students/{id}` with `{ id }` filled in and encoded; throws when a value is missing. */
export function fillPath(template: string, params: Record<string, unknown> = {}): string {
  return template.replace(/\{(\w+)\}/g, (_, name: string) => {
    const value = params[name]
    if (value === undefined || value === null || value === '') throw new Error(`Missing path parameter ${name} for ${template}`)
    return encodeURIComponent(String(value))
  })
}

/** `?a=1&b=2` for the defined values, or an empty string. */
export function queryString(query: Record<string, unknown> = {}): string {
  const search = new URLSearchParams()
  for (const [name, value] of Object.entries(query)) {
    if (value !== undefined && value !== null) search.append(name, String(value))
  }
  const text = search.toString()
  return text ? `?${text}` : ''
}

export function apiGet<P extends GetPath>(path: P, options: GetOptions<P> = {}): Promise<GetResponse<P>> {
  const url = fillPath(path, options.path as Record<string, unknown> | undefined) + queryString(options.query as Record<string, unknown> | undefined)
  return request<GetResponse<P>>(url)
}
