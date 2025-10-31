;; upgrade-verification.clar

;; Define the fungible-token trait
(use-trait fungible-token .sip-010-trait-ft-standard.fungible-token)

(define-constant ERR-NOT-AUTHORIZED u200)
(define-constant ERR-SCHOOL-NOT-REGISTERED u201)
(define-constant ERR-INVALID-SPEED u202)
(define-constant ERR-UPGRADE-ALREADY-EXISTS u203)
(define-constant ERR-UPGRADE-NOT-FOUND u204)
(define-constant ERR-INVALID-PROOF u205)
(define-constant ERR-VERIFICATION-FAILED u206)
(define-constant ERR-MIN-SPEED-NOT-MET u207)

(define-constant MIN-SPEED-MBPS u10)
(define-constant SCHOOL-REGISTRY .school-registry)
(define-constant REWARD-DISTRIBUTION .reward-distribution)

(define-map upgrades
  { school: principal, upgrade-id: uint }
  { speed-mbps: uint, proof-hash: (buff 32), timestamp: uint, verified: bool, verifier: principal }
)

(define-map upgrade-counter principal uint)

(define-data-var admin principal tx-sender)
(define-data-var oracle principal tx-sender)

(define-read-only (get-upgrade (school principal) (upgrade-id uint))
  (map-get? upgrades { school: school, upgrade-id: upgrade-id })
)

(define-read-only (get-upgrade-count (school principal))
  (default-to u0 (map-get? upgrade-counter school))
)

(define-read-only (is-verified (school principal) (upgrade-id uint))
  (match (map-get? upgrades { school: school, upgrade-id: upgrade-id })
    upgrade (ok (get verified upgrade))
    (err ERR-UPGRADE-NOT-FOUND)
  )
)

(define-private (is-admin)
  (is-eq tx-sender (var-get admin))
)

(define-private (is-oracle)
  (is-eq tx-sender (var-get oracle))
)

(define-private (is-school-registered (school principal))
  (let ((response (contract-call? SCHOOL-REGISTRY is-registered school)))
    (and (is-ok response) (unwrap! response false))
  )
)

(define-public (submit-upgrade (school principal) (speed-mbps uint) (proof-hash (buff 32)))
  (let (
    (counter (get-upgrade-count school))
    (upgrade-id (+ counter u1))
  )
    (asserts! (is-school-registered school) (err ERR-SCHOOL-NOT-REGISTERED))
    (asserts! (>= speed-mbps MIN-SPEED-MBPS) (err ERR-MIN-SPEED-NOT-MET))
    (asserts! (is-none (map-get? upgrades { school: school, upgrade-id: upgrade-id })) (err ERR-UPGRADE-ALREADY-EXISTS))
    (map-set upgrades
      { school: school, upgrade-id: upgrade-id }
      { speed-mbps: speed-mbps, proof-hash: proof-hash, timestamp: block-height, verified: false, verifier: tx-sender }
    )
    (map-set upgrade-counter school upgrade-id)
    (print { event: "upgrade-submitted", school: school, upgrade-id: upgrade-id, speed: speed-mbps })
    (ok upgrade-id)
  )
)

(define-public (verify-upgrade (school principal) (upgrade-id uint))
  (let ((upgrade (map-get? upgrades { school: school, upgrade-id: upgrade-id })))
    (asserts! (or (is-oracle) (is-admin)) (err ERR-NOT-AUTHORIZED))
    (asserts! (is-some upgrade) (err ERR-UPGRADE-NOT-FOUND))
    (let ((data (unwrap! upgrade (err ERR-UPGRADE-NOT-FOUND))))
      (asserts! (not (get verified data)) (err ERR-VERIFICATION-FAILED))
      (map-set upgrades
        { school: school, upgrade-id: upgrade-id }
        (merge data { verified: true, verifier: tx-sender })
      )
      (print { event: "upgrade-verified", school: school, upgrade-id: upgrade-id })
      (try! (contract-call? REWARD-DISTRIBUTION distribute-reward school upgrade-id (get speed-mbps data)))
      (ok true)
    )
  )
)

(define-public (reject-upgrade (school principal) (upgrade-id uint))
  (let ((upgrade (map-get? upgrades { school: school, upgrade-id: upgrade-id })))
    (asserts! (or (is-oracle) (is-admin)) (err ERR-NOT-AUTHORIZED))
    (asserts! (is-some upgrade) (err ERR-UPGRADE-NOT-FOUND))
    (let ((data (unwrap! upgrade (err ERR-UPGRADE-NOT-FOUND))))
      (asserts! (not (get verified data)) (err ERR-VERIFICATION-FAILED))
      (map-delete upgrades { school: school, upgrade-id: upgrade-id })
      (print { event: "upgrade-rejected", school: school, upgrade-id: upgrade-id })
      (ok true)
    )
  )
)

(define-public (set-oracle (new-oracle principal))
  (begin
    (asserts! (is-admin) (err ERR-NOT-AUTHORIZED))
    (var-set oracle new-oracle)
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

(define-public (emergency-withdraw (token <fungible-token>) (amount uint))
  (begin
    (asserts! (is-admin) (err ERR-NOT-AUTHORIZED))
    (contract-call? token transfer amount tx-sender (as-contract tx-sender) none)
  )
)