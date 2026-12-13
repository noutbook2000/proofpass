package proofpass_demo

import (
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"
	"gno.land/p/nt/urequire/v0"
	"gno.land/r/g1s0dcam0gtd9mm9dkwnrrdrn7lz72wj6g7ga733/proofpass"
)

var (
	holder   = testutils.TestAddress("holder")
	stranger = testutils.TestAddress("stranger")
	issuerA  = testutils.TestAddress("issuerA")
	issuerB  = testutils.TestAddress("issuerB") // admitted, but not trusted by this demo
	demoOwn  = testutils.TestAddress("demo-owner")
)

const kind = "hackathon.builder"

// P11: the action is available only with a valid credential from the
// specified issuer, and closes again after revocation and suspension.
func TestP11_ThirdPartyVerifier(cur realm, t *testing.T) {
	owner = demoOwn
	// When imported in a test, ProofPass's init has no origin caller, so no
	// admin exists yet; on-chain the deployer is the admin.
	ppAdmin := testutils.TestAddress("pp-admin")
	testing.SetRealm(testing.NewUserRealm(ppAdmin))
	proofpass.ClaimAdmin(cross(cur))
	urequire.Equal(t, ppAdmin, proofpass.Admin())

	// ProofPass setup through real cross-realm calls, each signed by its role.
	testing.SetRealm(testing.NewUserRealm(holder))
	proofpass.CreateProfile(cross(cur), "Holder", "")
	testing.SetRealm(testing.NewUserRealm(stranger))
	proofpass.CreateProfile(cross(cur), "Stranger", "")
	testing.SetRealm(testing.NewUserRealm(ppAdmin))
	proofpass.RegisterIssuer(cross(cur), issuerA, "Trusted Org", "")
	proofpass.RegisterIssuer(cross(cur), issuerB, "Untrusted Org", "")

	// no policy yet
	testing.SetRealm(testing.NewUserRealm(holder))
	uassert.AbortsWithMessage(t, cur, ErrNoPolicy, func() {
		SignGuestbook(cross(cur), "hello")
	})

	// only the demo owner can set the policy
	testing.SetRealm(testing.NewUserRealm(stranger))
	uassert.AbortsWithMessage(t, cur, ErrNotOwner, func() {
		SetPolicy(cross(cur), stranger, kind)
	})
	testing.SetRealm(testing.NewUserRealm(demoOwn))
	SetPolicy(cross(cur), issuerA, kind)

	// a credential from an admitted but untrusted issuer does not open the door
	testing.SetRealm(testing.NewUserRealm(issuerB))
	idB := proofpass.OfferAttestation(cross(cur), holder, kind, "Builder", "From B", "", 0)
	testing.SetRealm(testing.NewUserRealm(holder))
	proofpass.AcceptAttestation(cross(cur), idB)
	ok, reason, _ := CanEnter(holder)
	uassert.False(t, ok)
	uassert.Equal(t, "no_record", reason)
	uassert.AbortsWithMessage(t, cur, ErrNoCredential+" (no_record)", func() {
		SignGuestbook(cross(cur), "hello")
	})

	// pending offer from the trusted issuer: still denied
	testing.SetRealm(testing.NewUserRealm(issuerA))
	idA := proofpass.OfferAttestation(cross(cur), holder, kind, "Builder", "From A", "", 0)
	testing.SetRealm(testing.NewUserRealm(holder))
	uassert.AbortsWithMessage(t, cur, ErrNoCredential+" (pending)", func() {
		SignGuestbook(cross(cur), "hello")
	})

	// accepted: allowed
	proofpass.AcceptAttestation(cross(cur), idA)
	n := SignGuestbook(cross(cur), "Shipped it!")
	uassert.Equal(t, 1, n)
	ok, reason, rid := CanEnter(holder)
	uassert.True(t, ok)
	uassert.Equal(t, "valid", reason)
	uassert.Equal(t, idA, rid)
	uassert.True(t, strings.Contains(CanEnterJSON(holder), `"allowed":true`))

	// someone without the credential is denied
	testing.SetRealm(testing.NewUserRealm(stranger))
	uassert.AbortsWithMessage(t, cur, ErrNoCredential+" (no_record)", func() {
		SignGuestbook(cross(cur), "let me in")
	})

	// issuer suspension closes the door, restoration reopens it
	testing.SetRealm(testing.NewUserRealm(ppAdmin))
	proofpass.SetIssuerActive(cross(cur), issuerA, false)
	testing.SetRealm(testing.NewUserRealm(holder))
	uassert.AbortsWithMessage(t, cur, ErrNoCredential+" (issuer_suspended)", func() {
		SignGuestbook(cross(cur), "again")
	})
	testing.SetRealm(testing.NewUserRealm(ppAdmin))
	proofpass.SetIssuerActive(cross(cur), issuerA, true)

	// revocation by the issuer: denied again, without any action by this realm
	testing.SetRealm(testing.NewUserRealm(issuerA))
	proofpass.RevokeAttestation(cross(cur), idA)
	testing.SetRealm(testing.NewUserRealm(holder))
	uassert.AbortsWithMessage(t, cur, ErrNoCredential+" (revoked)", func() {
		SignGuestbook(cross(cur), "still here?")
	})
	ok, reason, _ = CanEnter(holder)
	uassert.False(t, ok)
	uassert.Equal(t, "revoked", reason)

	// history: the earlier entry remains, rendered safely
	out := Render("")
	urequire.True(t, strings.Contains(out, "Shipped it"), out)
	uassert.True(t, strings.Contains(out, "record #"), out)
}
