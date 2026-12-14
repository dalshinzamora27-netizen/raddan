// Cloudflare Pages Function for every /api/* path (spec 009, RF-37).
// BACKEND_URL is set by deploy/publicar.ps1 as a Pages secret: the tunnel address is never in the code.
import { forward } from '../proxy'

interface Context {
  request: Request
  env: { BACKEND_URL?: string }
}

export const onRequest = ({ request, env }: Context): Promise<Response> => forward(request, env.BACKEND_URL)
