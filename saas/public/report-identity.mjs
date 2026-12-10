export function clientIdentityRows(out) {
  const {client={},mission={}} = out;
  const scope = {...(mission.client_scope || {}),...(client.scope || {})};
  return [
    ["Identifiant légal",scope.client_legal_identifier || client.siren || mission.client_siren],
    ["N° de TVA",scope.client_vat_id],
    ["Adresse du siège",[scope.client_address || client.address,scope.client_address_line_2,
      [scope.client_postal_code,scope.client_city || client.city].filter(Boolean).join(" "),scope.client_country || client.country].filter(Boolean).join(", ")]
  ].filter(([,value])=>value);
}
