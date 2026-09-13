import test from "node:test";
import assert from "node:assert/strict";
import {
  ipfsImageUri,
  selectGeoAvatar,
  type AvatarProfile,
} from "../server/avatars";
import type { Curator } from "../shared/model";

const cid = "bafybeidqe5yuhsrs7x6mgrggy5laqew2wtjyvciculdjecc2q7pqijs7qu";
const other = "bafybeihqt4u6wrqdekneyi743lt3kw7unvoucl3co4kpvgfvya5wkghy7i";
const c: Curator = {
  id: "c",
  accountIds: ["personal"],
  profileId: "p",
  legacyIds: [],
  name: "Person",
  description: "",
  avatar: "/avatars/old.png",
  skills: [],
  identity: "resolved",
};
const profile = (images: { uri: string; space?: string }[]): AvatarProfile => ({
  id: "p",
  avatar: {
    pageInfo: { hasNextPage: false },
    nodes: images.map((image, i) => ({
      id: String(i),
      spaceId: image.space ?? "personal",
      toEntity: {
        id: "image-" + i,
        image: {
          pageInfo: { hasNextPage: false },
          nodes: [{ text: image.uri, spaceId: image.space ?? "personal" }],
        },
      },
    })),
  },
});

test("IPFS URLs canonicalize by content ID and reject unsafe/invalid paths", () => {
  assert.equal(ipfsImageUri("ipfs://" + cid), "ipfs://" + cid);
  assert.equal(ipfsImageUri("https://ipfs.io/ipfs/" + cid), "ipfs://" + cid);
  assert.equal(
    ipfsImageUri("https://" + cid + ".ipfs.dweb.link/avatar.png"),
    "ipfs://" + cid + "/avatar.png",
  );
  for (const url of [
    "file:///etc/passwd",
    "http://127.0.0.1/private",
    "data:image/png;base64,AAAA",
    "ipfs://" + cid + "/../secret",
    "ipfs://" + cid + "/%2fsecret",
    "ipfs://" + cid + "/%00",
    "ipfs://invalid",
  ])
    assert.equal(ipfsImageUri(url), null, url);
});

test("confirmed avatar absence is distinct from unresolved identity and missing metadata", () => {
  assert.equal(selectGeoAvatar(c, profile([])).status, "none");
  assert.equal(
    selectGeoAvatar({ ...c, profileId: undefined }, undefined).status,
    "unresolved",
  );
  assert.equal(selectGeoAvatar(c, undefined).status, "unavailable");
  const partial = profile([]);
  partial.avatar.pageInfo.hasNextPage = true;
  assert.equal(selectGeoAvatar(c, partial).status, "unavailable");
  const broken = profile([{ uri: "" }]);
  assert.equal(selectGeoAvatar(c, broken).status, "unavailable");
  assert.equal(c.avatar, "/avatars/old.png");
});

test("avatar selection prefers the linked personal space and never guesses between conflicting source images", () => {
  const selected = selectGeoAvatar(
    c,
    profile([
      { uri: "ipfs://" + cid },
      { uri: "ipfs://" + other, space: "elsewhere" },
    ]),
  );
  assert.equal(selected.status, "available");
  assert.equal(selected.url, "ipfs://" + cid);
  assert.equal(
    selectGeoAvatar(
      c,
      profile([{ uri: "ipfs://" + cid }, { uri: "ipfs://" + other }]),
    ).status,
    "ambiguous",
  );
  assert.equal(
    selectGeoAvatar(
      c,
      profile([
        { uri: "ipfs://" + cid },
        { uri: "https://ipfs.io/ipfs/" + cid },
      ]),
    ).status,
    "available",
  );
});

test("partial image values and unsupported URLs preserve uncertainty instead of removing an image", () => {
  const partial = profile([{ uri: "ipfs://" + cid }]);
  partial.avatar.nodes[0].toEntity!.image.pageInfo.hasNextPage = true;
  assert.equal(selectGeoAvatar(c, partial).status, "unavailable");
  assert.equal(
    selectGeoAvatar(c, profile([{ uri: "https://example.com/avatar.jpg" }]))
      .status,
    "unavailable",
  );
  assert.equal(
    selectGeoAvatar(c, profile([{ uri: "file:///private.jpg" }])).status,
    "unavailable",
  );
});
