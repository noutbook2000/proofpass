package proofpass

import (
	"strconv"
	"strings"
	"testing"
	"time"

	"gno.land/p/nt/avl/v0"
	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"
	"gno.land/p/nt/urequire/v0"
)

var (
	adminAddr = testutils.TestAddress("admin")
	alice     = testutils.TestAddress("alice") // holder
	bob       = testutils.TestAddress("bob")   // second holder
	org       = testutils.TestAddress("org")   // issuer
	org2      = testutils.TestAddress("org2")  // second issuer
	mallory   = testutils.TestAddress("mallory")
)

const desc = "Built and shipped a project at the Gnome Tavern hackathon."

// reset restores a clean registry with adminAddr as admin.
func reset() {
	admin = adminAddr
	profiles = avl.Tree{}
	issuers = avl.Tree{}
	attestations = avl.Tree{}
	bySubject = avl.Tree{}
	byIssuer = avl.Tree{}
	byCombo = avl.Tree{}
	lastID = 0
	acceptedCount = 0
	revokedCount = 0
}

// setup: alice and bob have profiles, org and org2 are admitted issuers.
func setup(cur realm) {
	reset()
	testing.SetRealm(testing.NewUserRealm(alice))
	CreateProfile(cross(cur), "Alice", "Builder")
	testing.SetRealm(testing.NewUserRealm(bob))
	CreateProfile(cross(cur), "Bob", "")
	testing.SetRealm(testing.NewUserRealm(adminAddr))
	RegisterIssuer(cross(cur), org, "Gnome Tavern", "https://dorahacks.io/hackathon/gnome-tavern")
	RegisterIssuer(cross(cur), org2, "Other DAO", "")
}

func offer(cur realm, from, to address, kind string, expiresAt int64) uint64 {
	testing.SetRealm(testing.NewUserRealm(from))
	return OfferAttestation(cross(cur), to, kind, "Hackathon Builder", desc, "", expiresAt)
}

func accept(cur realm, who address, id uint64) {
	testing.SetRealm(testing.NewUserRealm(who))
	AcceptAttestation(cross(cur), id)
}

func statusOf(id uint64) Status {
	a, _, _ := GetAttestation(id)
	return a.Status
}

func now() int64 { return time.Now().Unix() }

// P01
func TestP01_CreateProfile(cur realm, t *testing.T) {
	reset()
	testing.SetRealm(testing.NewUserRealm(alice))
	CreateProfile(cross(cur), "  Alice  ", "Gno builder")
	p, ok := GetProfile(alice)
	urequire.True(t, ok)
	uassert.Equal(t, alice, p.Owner)
	uassert.Equal(t, "Alice", p.DisplayName) // trimmed
	uassert.Equal(t, "Gno builder", p.Bio)
	uassert.True(t, p.CreatedAt > 0)
	uassert.Equal(t, 1, profiles.Size())
	_, ok = GetProfile(bob)
	uassert.False(t, ok)
	uassert.Equal(t, "null", GetProfileJSON(bob))
	uassert.True(t, strings.Contains(GetProfileJSON(alice), `"displayName":"Alice"`))
}

// P02
func TestP02_DuplicateAndUnauthorizedProfile(cur realm, t *testing.T) {
	reset()
	testing.SetRealm(testing.NewUserRealm(alice))
	CreateProfile(cross(cur), "Alice", "")

	uassert.AbortsWithMessage(t, cur, ErrProfileExists, func() {
		CreateProfile(cross(cur), "Alice again", "")
	})
	// bob has no profile: he cannot edit, and there is no API to target alice's.
	testing.SetRealm(testing.NewUserRealm(bob))
	uassert.AbortsWithMessage(t, cur, ErrNoProfile, func() {
		UpdateProfile(cross(cur), "Hacked", "")
	})
	p, _ := GetProfile(alice)
	uassert.Equal(t, "Alice", p.DisplayName)
	uassert.Equal(t, 1, profiles.Size())

	// input validation happens in the realm
	uassert.AbortsWithMessage(t, cur, "proofpass: displayName is required", func() {
		CreateProfile(cross(cur), "   ", "")
	})
	uassert.AbortsWithMessage(t, cur, "proofpass: displayName is too long", func() {
		CreateProfile(cross(cur), strings.Repeat("x", MaxDisplayName+1), "")
	})
	uassert.AbortsWithMessage(t, cur, "proofpass: bio is too long", func() {
		CreateProfile(cross(cur), "Bob", strings.Repeat("é", MaxBio+1))
	})
	uassert.AbortsWithMessage(t, cur, "proofpass: displayName contains control characters", func() {
		CreateProfile(cross(cur), "Bob\n# injected", "")
	})
	uassert.AbortsWithMessage(t, cur, "proofpass: bio contains control characters", func() {
		CreateProfile(cross(cur), "Bob", "line"+string(rune(0x2028))+"separator")
	})
	uassert.Equal(t, 1, profiles.Size())

	// the owner can update
	testing.SetRealm(testing.NewUserRealm(alice))
	UpdateProfile(cross(cur), "Alice B.", "New bio")
	p, _ = GetProfile(alice)
	uassert.Equal(t, "Alice B.", p.DisplayName)
	uassert.Equal(t, "New bio", p.Bio)
}

// P03
func TestP03_RegisterIssuer(cur realm, t *testing.T) {
	reset()
	testing.SetRealm(testing.NewUserRealm(mallory))
	uassert.AbortsWithMessage(t, cur, ErrNotAdmin, func() {
		RegisterIssuer(cross(cur), mallory, "Fake Org", "")
	})
	_, ok := GetIssuer(mallory)
	uassert.False(t, ok)

	testing.SetRealm(testing.NewUserRealm(adminAddr))
	RegisterIssuer(cross(cur), org, "Gnome Tavern", "https://example.org/path?x=1")
	iss, ok := GetIssuer(org)
	urequire.True(t, ok)
	uassert.True(t, iss.Active)
	uassert.Equal(t, "Gnome Tavern", iss.Name)

	uassert.AbortsWithMessage(t, cur, ErrIssuerExists, func() {
		RegisterIssuer(cross(cur), org, "Again", "")
	})
	uassert.AbortsWithMessage(t, cur, "proofpass: website must start with https://", func() {
		RegisterIssuer(cross(cur), org2, "Org2", "http://insecure.example")
	})
	uassert.AbortsWithMessage(t, cur, "proofpass: website contains a disallowed character", func() {
		RegisterIssuer(cross(cur), org2, "Org2", "https://x.org/a)[evil](javascript:alert(1)")
	})
	uassert.AbortsWithMessage(t, cur, "proofpass: issuer is not a valid address", func() {
		RegisterIssuer(cross(cur), address("not-an-address"), "Org2", "")
	})

	// suspension is admin-only too
	testing.SetRealm(testing.NewUserRealm(mallory))
	uassert.AbortsWithMessage(t, cur, ErrNotAdmin, func() {
		SetIssuerActive(cross(cur), org, false)
	})
}

// P04
func TestP04_OfferByUnknownOrSuspendedIssuer(cur realm, t *testing.T) {
	setup(cur)
	testing.SetRealm(testing.NewUserRealm(mallory))
	uassert.AbortsWithMessage(t, cur, ErrIssuerNotFound, func() {
		OfferAttestation(cross(cur), alice, "hackathon.builder", "Builder", desc, "", 0)
	})
	testing.SetRealm(testing.NewUserRealm(adminAddr))
	SetIssuerActive(cross(cur), org, false)
	testing.SetRealm(testing.NewUserRealm(org))
	uassert.AbortsWithMessage(t, cur, ErrIssuerInactive, func() {
		OfferAttestation(cross(cur), alice, "hackathon.builder", "Builder", desc, "", 0)
	})
	// the admin cannot issue on another issuer's behalf: there is no issuer parameter,
	// and the admin itself is not an issuer.
	testing.SetRealm(testing.NewUserRealm(adminAddr))
	uassert.AbortsWithMessage(t, cur, ErrIssuerNotFound, func() {
		OfferAttestation(cross(cur), alice, "hackathon.builder", "Builder", desc, "", 0)
	})
	uassert.Equal(t, 0, attestations.Size())
}

// P05
func TestP05_OfferAndAccept(cur realm, t *testing.T) {
	setup(cur)
	hash := strings.Repeat("AB", 32)
	testing.SetRealm(testing.NewUserRealm(org))
	id := OfferAttestation(cross(cur), alice, "hackathon.builder", "Hackathon Builder", desc, hash, 0)
	uassert.Equal(t, uint64(1), id)
	a, v, ok := GetAttestation(id)
	urequire.True(t, ok)
	uassert.Equal(t, StatusPending.String(), (a.Status).String())
	uassert.Equal(t, strings.Repeat("ab", 32), a.EvidenceHash) // normalized
	uassert.False(t, v.Valid)
	uassert.Equal(t, ReasonPending, v.Reason)
	uassert.False(t, HasValidCredential(alice, org, "hackathon.builder"))

	// only the subject can accept
	for _, who := range []address{bob, org, adminAddr, mallory} {
		testing.SetRealm(testing.NewUserRealm(who))
		uassert.AbortsWithMessage(t, cur, ErrNotSubject, func() {
			AcceptAttestation(cross(cur), id)
		})
	}
	accept(cur, alice, id)
	a, v, _ = GetAttestation(id)
	uassert.Equal(t, StatusActive.String(), (a.Status).String())
	uassert.True(t, a.AcceptedAt > 0)
	uassert.True(t, v.Valid)
	uassert.True(t, HasValidCredential(alice, org, "hackathon.builder"))
	uassert.False(t, HasValidCredential(alice, org2, "hackathon.builder")) // other issuer
	uassert.False(t, HasValidCredential(bob, org, "hackathon.builder"))    // other subject
	uassert.AbortsWithMessage(t, cur, ErrNotPending, func() {
		AcceptAttestation(cross(cur), id)
	})

	// offers only to existing profiles, never to self, with valid fields
	testing.SetRealm(testing.NewUserRealm(org))
	uassert.AbortsWithMessage(t, cur, ErrNoProfile, func() {
		OfferAttestation(cross(cur), mallory, "hackathon.builder", "T", desc, "", 0)
	})
	testing.SetRealm(testing.NewUserRealm(adminAddr))
	CreateProfile(cross(cur), "Admin", "")
	testing.SetRealm(testing.NewUserRealm(org))
	CreateProfile(cross(cur), "Org", "")
	uassert.AbortsWithMessage(t, cur, ErrSelfIssue, func() {
		OfferAttestation(cross(cur), org, "hackathon.builder", "T", desc, "", 0)
	})
	uassert.AbortsWithMessage(t, cur, "proofpass: kind must use only a-z, 0-9, '.', '-', '_'", func() {
		OfferAttestation(cross(cur), bob, "Hackathon Builder", "T", desc, "", 0)
	})
	uassert.AbortsWithMessage(t, cur, "proofpass: kind has a misplaced separator", func() {
		OfferAttestation(cross(cur), bob, "dao..contributor", "T", desc, "", 0)
	})
	uassert.AbortsWithMessage(t, cur, "proofpass: title is too long", func() {
		OfferAttestation(cross(cur), bob, "dao.contributor", strings.Repeat("t", MaxTitle+1), desc, "", 0)
	})
	uassert.AbortsWithMessage(t, cur, "proofpass: description is too long", func() {
		OfferAttestation(cross(cur), bob, "dao.contributor", "T", strings.Repeat("d", MaxDescription+1), "", 0)
	})
	uassert.AbortsWithMessage(t, cur, "proofpass: evidenceHash must be a 64-character hex SHA-256 digest", func() {
		OfferAttestation(cross(cur), bob, "dao.contributor", "T", desc, "abc", 0)
	})
	uassert.AbortsWithMessage(t, cur, "proofpass: evidenceHash must be hexadecimal", func() {
		OfferAttestation(cross(cur), bob, "dao.contributor", "T", desc, strings.Repeat("zz", 32), 0)
	})
}

// P06
func TestP06_DuplicateIssuance(cur realm, t *testing.T) {
	setup(cur)
	id1 := offer(cur, org, alice, "hackathon.builder", 0)
	testing.SetRealm(testing.NewUserRealm(org))
	uassert.AbortsWithMessage(t, cur, ErrDuplicate, func() {
		OfferAttestation(cross(cur), alice, "hackathon.builder", "Again", desc, "", 0)
	})
	accept(cur, alice, id1)
	testing.SetRealm(testing.NewUserRealm(org))
	uassert.AbortsWithMessage(t, cur, ErrDuplicate, func() {
		OfferAttestation(cross(cur), alice, "hackathon.builder", "Again", desc, "", 0)
	})
	// other kind, other issuer, other subject are independent
	idKind := offer(cur, org, alice, "dao.contributor", 0)
	idIssuer := offer(cur, org2, alice, "hackathon.builder", 0)
	idSubject := offer(cur, org, bob, "hackathon.builder", 0)
	uassert.Equal(t, uint64(2), idKind)
	uassert.Equal(t, uint64(3), idIssuer)
	uassert.Equal(t, uint64(4), idSubject)

	// re-issuance after revocation is a new record with a new ID
	testing.SetRealm(testing.NewUserRealm(org))
	RevokeAttestation(cross(cur), id1)
	id5 := offer(cur, org, alice, "hackathon.builder", 0)
	uassert.Equal(t, uint64(5), id5)
	uassert.Equal(t, StatusRevoked.String(), (statusOf(id1)).String())
	uassert.False(t, HasValidCredential(alice, org, "hackathon.builder"))
	accept(cur, alice, id5)
	uassert.True(t, HasValidCredential(alice, org, "hackathon.builder"))
}

// P07
func TestP07_CancelAndDecline(cur realm, t *testing.T) {
	setup(cur)
	idDecl := offer(cur, org, alice, "hackathon.builder", 0)
	testing.SetRealm(testing.NewUserRealm(org))
	uassert.AbortsWithMessage(t, cur, ErrNotSubject, func() {
		DeclineAttestation(cross(cur), idDecl)
	})
	testing.SetRealm(testing.NewUserRealm(alice))
	DeclineAttestation(cross(cur), idDecl)
	uassert.Equal(t, StatusDeclined.String(), (statusOf(idDecl)).String())
	uassert.AbortsWithMessage(t, cur, ErrNotPending, func() {
		AcceptAttestation(cross(cur), idDecl)
	})
	uassert.AbortsWithMessage(t, cur, ErrNotPending, func() {
		DeclineAttestation(cross(cur), idDecl)
	})
	testing.SetRealm(testing.NewUserRealm(org))
	uassert.AbortsWithMessage(t, cur, ErrNotPending, func() {
		CancelOffer(cross(cur), idDecl)
	})

	idCanc := offer(cur, org, alice, "hackathon.builder", 0) // allowed after decline
	for _, who := range []address{alice, org2, adminAddr} {
		testing.SetRealm(testing.NewUserRealm(who))
		uassert.AbortsWithMessage(t, cur, ErrNotIssuer, func() {
			CancelOffer(cross(cur), idCanc)
		})
	}
	testing.SetRealm(testing.NewUserRealm(org))
	CancelOffer(cross(cur), idCanc)
	uassert.Equal(t, StatusCancelled.String(), (statusOf(idCanc)).String())
	testing.SetRealm(testing.NewUserRealm(alice))
	uassert.AbortsWithMessage(t, cur, ErrNotPending, func() {
		AcceptAttestation(cross(cur), idCanc)
	})
	a, v, _ := GetAttestation(idCanc)
	uassert.True(t, a.ClosedAt > 0)
	uassert.Equal(t, ReasonCancelled, v.Reason)
	uassert.False(t, HasValidCredential(alice, org, "hackathon.builder"))
	testing.SetRealm(testing.NewUserRealm(alice))
	uassert.AbortsWithMessage(t, cur, ErrNotFound, func() {
		AcceptAttestation(cross(cur), 999)
	})
}

// P08
func TestP08_Revoke(cur realm, t *testing.T) {
	setup(cur)
	id := offer(cur, org, alice, "hackathon.builder", 0)
	testing.SetRealm(testing.NewUserRealm(org))
	uassert.AbortsWithMessage(t, cur, ErrNotActive, func() {
		RevokeAttestation(cross(cur), id) // still pending
	})
	accept(cur, alice, id)
	for _, who := range []address{alice, org2, adminAddr, mallory} {
		testing.SetRealm(testing.NewUserRealm(who))
		uassert.AbortsWithMessage(t, cur, ErrNotIssuer, func() {
			RevokeAttestation(cross(cur), id)
		})
	}
	uassert.True(t, HasValidCredential(alice, org, "hackathon.builder"))
	testing.SetRealm(testing.NewUserRealm(org))
	RevokeAttestation(cross(cur), id)
	a, v, ok := GetAttestation(id)
	urequire.True(t, ok) // history intact
	uassert.Equal(t, StatusRevoked.String(), (a.Status).String())
	uassert.True(t, a.RevokedAt > 0)
	uassert.Equal(t, ReasonRevoked, v.Reason)
	uassert.False(t, HasValidCredential(alice, org, "hackathon.builder"))
	valid, reason, rid := CheckCredential(alice, org, "hackathon.builder")
	uassert.False(t, valid)
	uassert.Equal(t, ReasonRevoked, reason)
	uassert.Equal(t, id, rid)
	items, _ := ListAttestations(alice, 0, 10)
	uassert.Equal(t, 1, len(items)) // still listed on the profile
	uassert.AbortsWithMessage(t, cur, ErrNotActive, func() {
		RevokeAttestation(cross(cur), id)
	})

	// a suspended issuer can still revoke its own credential
	id2 := offer(cur, org, bob, "hackathon.builder", 0)
	accept(cur, bob, id2)
	testing.SetRealm(testing.NewUserRealm(adminAddr))
	SetIssuerActive(cross(cur), org, false)
	testing.SetRealm(testing.NewUserRealm(org))
	RevokeAttestation(cross(cur), id2)
	uassert.Equal(t, StatusRevoked.String(), (statusOf(id2)).String())
}

// P09
func TestP09_Expiry(cur realm, t *testing.T) {
	setup(cur)
	testing.SetRealm(testing.NewUserRealm(org))
	uassert.AbortsWithMessage(t, cur, ErrExpiryInPast, func() {
		OfferAttestation(cross(cur), alice, "course.completed", "T", desc, "", now())
	})
	uassert.AbortsWithMessage(t, cur, ErrExpiryInPast, func() {
		OfferAttestation(cross(cur), alice, "course.completed", "T", desc, "", -5)
	})

	id := offer(cur, org, alice, "course.completed", now()+60)
	accept(cur, alice, id)
	uassert.True(t, HasValidCredential(alice, org, "course.completed"))
	pend := offer(cur, org, bob, "course.completed", now()+60)

	testing.SkipHeights(20) // +100s of block time; no transaction touches the records
	uassert.False(t, HasValidCredential(alice, org, "course.completed"))
	_, reason, _ := CheckCredential(alice, org, "course.completed")
	uassert.Equal(t, ReasonExpired, reason)
	uassert.Equal(t, StatusActive.String(), (statusOf(id)).String()) // stored status unchanged; expiry is computed

	accept2 := func() { AcceptAttestation(cross(cur), pend) }
	testing.SetRealm(testing.NewUserRealm(bob))
	uassert.AbortsWithMessage(t, cur, ErrOfferExpired, accept2)

	// an expired credential no longer blocks re-issuance
	id3 := offer(cur, org, alice, "course.completed", 0)
	uassert.True(t, id3 > pend)
}

// P10
func TestP10_SuspendIssuer(cur realm, t *testing.T) {
	setup(cur)
	id := offer(cur, org, alice, "hackathon.builder", 0)
	accept(cur, alice, id)
	pend := offer(cur, org, bob, "hackathon.builder", 0)

	testing.SetRealm(testing.NewUserRealm(adminAddr))
	SetIssuerActive(cross(cur), org, false)
	uassert.AbortsWithMessage(t, cur, ErrIssuerNoChange, func() {
		SetIssuerActive(cross(cur), org, false)
	})
	uassert.False(t, HasValidCredential(alice, org, "hackathon.builder"))
	_, reason, _ := CheckCredential(alice, org, "hackathon.builder")
	uassert.Equal(t, ReasonIssuerSuspended, reason)
	a, _, ok := GetAttestation(id)
	urequire.True(t, ok)
	uassert.Equal(t, StatusActive.String(), (a.Status).String()) // history untouched
	items, _ := ListAttestations(alice, 0, 10)
	uassert.Equal(t, 1, len(items))

	testing.SetRealm(testing.NewUserRealm(bob))
	uassert.AbortsWithMessage(t, cur, ErrIssuerInactive, func() {
		AcceptAttestation(cross(cur), pend)
	})

	testing.SetRealm(testing.NewUserRealm(adminAddr))
	SetIssuerActive(cross(cur), org, true)
	uassert.True(t, HasValidCredential(alice, org, "hackathon.builder"))
	accept(cur, bob, pend)
	uassert.True(t, HasValidCredential(bob, org, "hackathon.builder"))
}

// P12
func TestP12_Listings(cur realm, t *testing.T) {
	setup(cur)
	items, next := ListAttestations(alice, 0, 10)
	uassert.Equal(t, 0, len(items))
	uassert.Equal(t, uint64(0), next)
	uassert.Equal(t, `{"items":[],"next":0}`, ListAttestationsJSON(alice, 0, 10))

	const total = 55
	for i := 1; i <= total; i++ {
		offer(cur, org, alice, "kind."+strconv.Itoa(i), 0)
	}
	offer(cur, org2, bob, "other.kind", 0) // id 56, not alice's

	// default page size and the hard cap
	items, _ = ListAttestations(alice, 0, 0)
	uassert.Equal(t, DefaultPageSize, len(items))
	items, next = ListAttestations(alice, 0, 1000)
	uassert.Equal(t, MaxPageSize, len(items))
	uassert.Equal(t, uint64(6), next)

	// walk every page: newest first, no gaps, no duplicates
	seen := 0
	var cursor uint64
	expect := uint64(total)
	for {
		items, next = ListAttestations(alice, cursor, 20)
		for _, a := range items {
			uassert.Equal(t, expect, a.ID)
			uassert.Equal(t, alice, a.Subject)
			expect--
			seen++
		}
		if next == 0 {
			break
		}
		cursor = next
	}
	uassert.Equal(t, total, seen)

	issued, next := ListIssued(org2, 0, 10)
	uassert.Equal(t, 1, len(issued))
	uassert.Equal(t, uint64(56), issued[0].ID)
	uassert.Equal(t, uint64(0), next)
	items, next = ListAttestations(alice, 1, 10) // nothing below id 1
	uassert.Equal(t, 0, len(items))

	iss, nextIss := ListIssuers("", 1)
	uassert.Equal(t, 1, len(iss))
	urequire.True(t, nextIss != "")
	iss2, nextIss2 := ListIssuers(nextIss, 1)
	uassert.Equal(t, 1, len(iss2))
	uassert.Equal(t, "", nextIss2)
	uassert.NotEqual(t, iss[0].Address, iss2[0].Address)
}

func TestAdminTransfer(cur realm, t *testing.T) {
	setup(cur)
	testing.SetRealm(testing.NewUserRealm(mallory))
	uassert.AbortsWithMessage(t, cur, ErrNotAdmin, func() {
		TransferAdmin(cross(cur), mallory)
	})
	testing.SetRealm(testing.NewUserRealm(adminAddr))
	TransferAdmin(cross(cur), bob)
	uassert.Equal(t, bob, Admin())
	uassert.AbortsWithMessage(t, cur, ErrNotAdmin, func() {
		RegisterIssuer(cross(cur), mallory, "X", "")
	})
}

func TestClaimAdminOnlyWhenUnset(cur realm, t *testing.T) {
	reset()
	testing.SetRealm(testing.NewUserRealm(mallory))
	uassert.AbortsWithMessage(t, cur, ErrAdminSet, func() {
		ClaimAdmin(cross(cur))
	})
	uassert.Equal(t, adminAddr, Admin())
	admin = ""
	testing.SetRealm(testing.NewUserRealm(bob))
	ClaimAdmin(cross(cur))
	uassert.Equal(t, bob, Admin())
	testing.SetRealm(testing.NewUserRealm(mallory))
	uassert.AbortsWithMessage(t, cur, ErrAdminSet, func() {
		ClaimAdmin(cross(cur))
	})
}

func TestJSONEscaping(cur realm, t *testing.T) {
	reset()
	testing.SetRealm(testing.NewUserRealm(alice))
	CreateProfile(cross(cur), "Al\"ice <b>&\\", "")
	js := GetProfileJSON(alice)
	uassert.True(t, strings.Contains(js, "\"displayName\":\"Al\\\"ice \\u003cb\\u003e\\u0026\\\\\""), js)
}

func TestRenderEscapesUserText(cur realm, t *testing.T) {
	setup(cur)
	testing.SetRealm(testing.NewUserRealm(mallory))
	CreateProfile(cross(cur), "[click](javascript:alert(1)) <script>", "# heading | pipe")
	id := offer(cur, org, mallory, "hackathon.builder", 0)
	accept(cur, mallory, id)

	out := Render("u/" + mallory.String())
	uassert.False(t, strings.Contains(out, "[click](javascript"), out)
	uassert.False(t, strings.Contains(out, "<script>"), out)
	uassert.True(t, strings.Contains(out, "\\[click\\]\\(javascript:alert\\(1\\)\\) \\<script\\>"), out)
	uassert.True(t, strings.Contains(out, "\\# heading \\| pipe"), out)
	uassert.True(t, strings.Contains(out, "Active · valid"), out)

	uassert.True(t, strings.Contains(Render(""), "# ProofPass"))
	uassert.True(t, strings.Contains(Render("issuers"), "Gnome Tavern"))
	uassert.True(t, strings.Contains(Render("i/"+org.String()), "Admitted issuer"))
	uassert.True(t, strings.Contains(Render("a/"+strconv.FormatUint(id, 10)), "Verification: `valid`"))
	v := Render("verify/" + mallory.String() + "/" + org.String() + "/hackathon.builder")
	uassert.True(t, strings.Contains(v, "✅ Valid"), v)
	uassert.True(t, strings.Contains(Render("a/999"), "# Not found"))
	uassert.True(t, strings.Contains(Render("nope/x/y"), "# Not found"))
	uassert.True(t, strings.Contains(Render("u/"+bob.String()), "# Bob"))
	uassert.True(t, strings.Contains(Render("u/"+org.String()), "Passport not found"))
}
