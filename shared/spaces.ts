export const GEO_ENDPOINT = "https://api-testnet.geobrowser.io/graphql";
export const NETWORK = "geo-testnet";
export const SPACE_SPECS = [
  [
    "c9f267dcb0d270718c2a3c45a64afd32",
    "Crypto",
    "canonical",
    "#d3a85c",
    "Markets, protocols & possibilities",
  ],
  [
    "41e851610e13a19441c4d980f2f2ce6b",
    "AI",
    "canonical",
    "#b29aea",
    "Intelligence, explored together",
  ],
  [
    "52c7ae149838b6d47ce0f3b2a5974546",
    "Health",
    "canonical",
    "#8db59a",
    "Knowledge for a healthier world",
  ],
  [
    "4582fbbee28a16589154f7e36f1ee3c5",
    "US Politics",
    "canonical",
    "#83a8c0",
    "Institutions, policy & people",
  ],
  [
    "89bd89bf28ff8a0963faf92a8c905e20",
    "World Affairs",
    "canonical",
    "#d49c7f",
    "Connecting a changing world",
  ],
  [
    "224406e0de3c48d78ef12774111b8b2f",
    "Relationships",
    "canonical",
    "#d999ae",
    "Understanding human connection",
  ],
  [
    "9b611b848b12491b9b6b43f3cf019b8b",
    "Software",
    "canonical",
    "#86b8ab",
    "The tools that move us forward",
  ],
  [
    "d69608290513c2a91102c939b3265bd7",
    "Industries",
    "canonical",
    "#b7ad7b",
    "How the world makes things",
  ],
  [
    "870e3b3068661e6280fad2ab456829bc",
    "Technology",
    "canonical",
    "#90abd3",
    "Ideas becoming reality",
  ],
  [
    "941964642f4d3e70ef48f54a3915277d",
    "AI Dataset",
    "dataset",
    "#b29aea",
    "The AI research commons",
  ],
  [
    "44eb138f564fbed6ed9ce543de1b849c",
    "Health Dataset",
    "dataset",
    "#8db59a",
    "An open health research library",
  ],
  [
    "da96a4c26e718bfa6c27c3b1f3c316cd",
    "World Affairs Dataset",
    "dataset",
    "#d49c7f",
    "Sources from around the world",
  ],
  [
    "19f11bc6f1a62ac434936af814d1f8b5",
    "Pharma",
    "canonical",
    "#bdabce",
    "Medicines, discovery & care",
  ],
  [
    "1b3d2963d14de99d4e440000125edb65",
    "US Politics Dataset",
    "dataset",
    "#83a8c0",
    "A shared civic knowledge base",
  ],
  [
    "5908c73ad336472ccbd983491d2d17e4",
    "Crypto Dataset",
    "dataset",
    "#d3a85c",
    "Research behind the protocols",
  ],
] as const;

export const SPACE_IDS = SPACE_SPECS.map((s) => s[0]);
export function geoSpaceUrl(id: string) {
  return `https://www.geobrowser.io/space/${id}`;
}
/** Geo NavUtils.toProposal uses the governance route and a proposalId query. */
/** A Geo entity page, inside its space when the space is known. */
export function geoEntityUrl(spaceId: string | null | undefined, id: string) {
  return spaceId
    ? `https://www.geobrowser.io/space/${encodeURIComponent(spaceId)}/${encodeURIComponent(id)}`
    : `https://www.geobrowser.io/${encodeURIComponent(id)}`;
}
export function geoProposalUrl(spaceId: string, proposalId: string) {
  return `${geoSpaceUrl(encodeURIComponent(spaceId))}/governance?${new URLSearchParams({ proposalId })}`;
}
export function canonicalId(value: string) {
  return value.replaceAll("-", "").toLowerCase();
}
