export function clientMetadata({ site, key }) {
  return {
    client_id: site.id,
    redirect_uris: [site.callback],
    subject_type: "pairwise",
    token_endpoint_auth_method: "private_key_jwt",
    token_endpoint_auth_signing_alg: "ES256",
    jwks: { keys: [key] },
  };
}
