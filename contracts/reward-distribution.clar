(define-constant ERR-NOT-AUTHORIZED u100)
(define-constant ERR-UPGRADE-NOT-VERIFIED u101)
(define-constant ERR-REWARD-ALREADY-CLAIMED u102)
(define-constant ERR-INSUFFICIENT-BALANCE u103)
(define-constant ERR-INVALID-TIER u104)
(define-constant ERR-SCHOOL-NOT-REGISTERED u105)
(define-constant ERR-INVALID-AMOUNT u106)
(define-constant ERR-VESTING-NOT-READY u107)

(define-constant TOKEN-CONTRACT .edu-token)
(define-constant SCHOOL-REGISTRY .school-registry)
(define-constant UPGRADE-VERIFIER .upgrade-verification)
(define-constant VESTING-CONTRACT .vesting)

(define-fungible-token edu-token u100000000)

(define-map reward-tiers
  { speed-mbps: uint }
  { tokens: uint, milestone-nft: (optional principal) }
)

(define-map claimed-rewards
  { school: principal, upgrade-id: uint }
  { amount: uint, claimed: bool, timestamp: uint }
)

(define-map school-balances
  principal
  uint
)

(define-data-var total-rewards-distributed uint u0)
(define-data-var admin principal tx-sender)

(define-read-only (get-reward-tier (speed uint))
  (map-get? reward-tiers { speed-mbps: speed })
)

(define-read-only (get-claimed-reward (school principal) (upgrade-id uint))
  (map-get? claimed-rewards { school: school, upgrade-id: upgrade-id })
)

(define-read-only (get-school-balance (school principal))
  (default-to u0 (map-get? school-balances school))
)

(define-read-only (get-total-rewards-distributed)
  (ok (var-get total-rewards-distributed))
)

(define-private (is-admin)
  (is-eq tx-sender (var-get admin))
)

(define-private (is-verified-upgrade (school principal) (upgrade-id uint))
  (let ((verifier-response (contract-call? UPGRADE-VERIFIER is-verified school upgrade-id)))
    (and (is-ok verifier-response) (unwrap! verifier-response false))
  )
)

(define-private (is-school-registered (school principal))
  (let ((registry-response (contract-call? SCHOOL-REGISTRY is-registered school)))
    (and (is-ok registry-response) (unwrap! registry-response false))
  )
)

(define-public (distribute-reward (school principal) (upgrade-id uint) (speed-mbps uint))
  (let (
    (tier (map-get? reward-tiers { speed-mbps: speed-mbps }))
    (already-claimed (map-get? claimed-rewards { school: school, upgrade-id: upgrade-id }))
  )
    (asserts! (is-school-registered school) (err ERR-SCHOOL-NOT-REGISTERED))
    (asserts! (is-verified-upgrade school upgrade-id) (err ERR-UPGRADE-NOT-VERIFIED))
    (asserts! (is-none already-claimed) (err ERR-REWARD-ALREADY-CLAIMED))
    (asserts! (is-some tier) (err ERR-INVALID-TIER))
    (let (
      (reward-data (unwrap! tier (err ERR-INVALID-TIER)))
      (amount (get tokens reward-data))
    )
      (asserts! (> amount u0) (err ERR-INVALID-AMOUNT))
      (try! (as-contract (contract-call? TOKEN-CONTRACT transfer amount tx-sender school none)))
      (map-set claimed-rewards
        { school: school, upgrade-id: upgrade-id }
        { amount: amount, claimed: true, timestamp: block-height }
      )
      (map-set school-balances school (+ (get-school-balance school) amount))
      (var-set total-rewards-distributed (+ (var-get total-rewards-distributed) amount))
      (print { event: "reward-distributed", school: school, upgrade-id: upgrade-id, amount: amount })
      (ok amount)
    )
  )
)

(define-public (claim-vested-reward (upgrade-id uint))
  (let (
    (school tx-sender)
    (claimed (map-get? claimed-rewards { school: school, upgrade-id: upgrade-id }))
  )
    (asserts! (is-some claimed) (err ERR-REWARD-ALREADY-CLAIMED))
    (let ((data (unwrap! claimed (err ERR-REWARD-ALREADY-CLAIMED))))
      (asserts! (get claimed data) (err ERR-REWARD-ALREADY-CLAIMED))
      (let ((vested (contract-call? VESTING-CONTRACT get-vested-amount school upgrade-id)))
        (asserts! (is-ok vested) (err ERR-VESTING-NOT-READY))
        (let ((amount (unwrap! vested (err ERR-VESTING-NOT-READY))))
          (asserts! (> amount u0) (err ERR-INVALID-AMOUNT))
          (try! (as-contract (contract-call? TOKEN-CONTRACT transfer amount tx-sender school none)))
          (map-set school-balances school (+ (get-school-balance school) amount))
          (var-set total-rewards-distributed (+ (var-get total-rewards-distributed) amount))
          (ok amount)
        )
      )
    )
  )
)

(define-public (add-reward-tier (speed uint) (tokens uint) (nft (optional principal)))
  (begin
    (asserts! (is-admin) (err ERR-NOT-AUTHORIZED))
    (asserts! (> speed u0) (err ERR-INVALID-TIER))
    (asserts! (> tokens u0) (err ERR-INVALID-AMOUNT))
    (map-set reward-tiers
      { speed-mbps: speed }
      { tokens: tokens, milestone-nft: nft }
    )
    (ok true)
  )
)

(define-public (update-reward-tier (speed uint) (tokens uint))
  (begin
    (asserts! (is-admin) (err ERR-NOT-AUTHORIZED))
    (asserts! (is-some (map-get? reward-tiers { speed-mbps: speed })) (err ERR-INVALID-TIER))
    (asserts! (> tokens u0) (err ERR-INVALID-AMOUNT))
    (map-set reward-tiers
      { speed-mbps: speed }
      { tokens: tokens, milestone-nft: (get milestone-nft (unwrap! (map-get? reward-tiers { speed-mbps: speed }) (err ERR-INVALID-TIER))) }
    )
    (ok true)
  )
)

(define-public (remove-reward-tier (speed uint))
  (begin
    (asserts! (is-admin) (err ERR-NOT-AUTHORIZED))
    (map-delete reward-tiers { speed-mbps: speed })
    (ok true)
  )
)

(define-public (transfer-admin (new-admin principal))
  (begin
    (asserts! (is-admin) (err ERR-NOT-AUTHORIZED))
    (var-set admin new-admin)
    (ok true)
  )
)

(define-public (mint-tokens (amount uint) (recipient principal))
  (begin
    (asserts! (is-admin) (err ERR-NOT-AUTHORIZED))
    (asserts! (> amount u0) (err ERR-INVALID-AMOUNT))
    (ft-mint? edu-token amount recipient)
  )
)

(define-public (withdraw-balance (amount uint))
  (let ((school tx-sender))
    (asserts! (<= amount (get-school-balance school)) (err ERR-INSUFFICIENT-BALANCE))
    (try! (as-contract (contract-call? TOKEN-CONTRACT transfer amount tx-sender school none)))
    (map-set school-balances school (- (get-school-balance school) amount))
    (ok true)
  )
)

(begin
  (map-set reward-tiers { speed-mbps: u50 } { tokens: u500, milestone-nft: none })
  (map-set reward-tiers { speed-mbps: u100 } { tokens: u1000, milestone-nft: none })
  (map-set reward-tiers { speed-mbps: u200 } { tokens: u2500, milestone-nft: none })
)