;; vesting.clar
(define-constant ERR-NOT-AUTHORIZED u400)
(define-constant ERR-UPGRADE-NOT-FOUND u401)
(define-constant ERR-REWARD-NOT-CLAIMED u402)
(define-constant ERR-VESTING-NOT-STARTED u403)
(define-constant ERR-VESTING-ALREADY-CLAIMED u404)
(define-constant ERR-INVALID-CLIFF u405)
(define-constant ERR-INVALID-DURATION u406)
(define-constant ERR-INSUFFICIENT-VESTED u407)
(define-constant ERR-INVALID-AMOUNT u408)

(define-constant REWARD-DISTRIBUTION .reward-distribution)
(define-constant UPGRADE-VERIFICATION .upgrade-verification)

(define-map vesting-schedules
  { school: principal, upgrade-id: uint }
  {
    total-amount: uint,
    claimed-amount: uint,
    start-height: uint,
    cliff-blocks: uint,
    duration-blocks: uint,
    last-claim-height: uint
  }
)

(define-data-var default-cliff uint u100)
(define-data-var default-duration uint u1000)
(define-data-var admin principal tx-sender)

(define-read-only (get-vesting-schedule (school principal) (upgrade-id uint))
  (map-get? vesting-schedules { school: school, upgrade-id: upgrade-id })
)

(define-read-only (get-vested-amount (school principal) (upgrade-id uint))
  (match (map-get? vesting-schedules { school: school, upgrade-id: upgrade-id })
    schedule
      (let (
        (current-height block-height)
        (start (get start-height schedule))
        (cliff-end (+ start (get cliff-blocks schedule)))
        (total (get total-amount schedule))
        (claimed (get claimed-amount schedule))
        (duration (get duration-blocks schedule))
      )
        (if (< current-height cliff-end)
          (ok u0)
          (let (
            (elapsed (if (> current-height cliff-end)
                        (- current-height cliff-end)
                        u0))
            (total-vested (if (> duration u0)
                            (/ (* total elapsed) duration)
                            total))
            (vested-now (if (> total-vested claimed)
                          (- total-vested claimed)
                          u0))
          )
            (ok vested-now)
          )
        )
      )
    (err ERR-UPGRADE-NOT-FOUND)
  )
)

(define-read-only (get-total-vested (school principal) (upgrade-id uint))
  (match (map-get? vesting-schedules { school: school, upgrade-id: upgrade-id })
    schedule (ok (get total-amount schedule))
    (err ERR-UPGRADE-NOT-FOUND)
  )
)

(define-private (is-admin)
  (is-eq tx-sender (var-get admin))
)

(define-private (is-reward-distributed (school principal) (upgrade-id uint))
  (let ((claimed (contract-call? REWARD-DISTRIBUTION get-claimed-reward school upgrade-id)))
    (and (is-some claimed) (get claimed (unwrap! claimed false)))
  )
)

(define-public (initialize-vesting (school principal) (upgrade-id uint) (amount uint))
  (let (
    (existing (map-get? vesting-schedules { school: school, upgrade-id: upgrade-id }))
  )
    (asserts! (is-admin) (err ERR-NOT-AUTHORIZED))
    (asserts! (is-reward-distributed school upgrade-id) (err ERR-REWARD-NOT-CLAIMED))
    (asserts! (is-none existing) (err ERR-UPGRADE-NOT-FOUND))
    (asserts! (> amount u0) (err ERR-INVALID-AMOUNT))
    (map-set vesting-schedules
      { school: school, upgrade-id: upgrade-id }
      {
        total-amount: amount,
        claimed-amount: u0,
        start-height: block-height,
        cliff-blocks: (var-get default-cliff),
        duration-blocks: (var-get default-duration),
        last-claim-height: u0
      }
    )
    (print { event: "vesting-initialized", school: school, upgrade-id: upgrade-id, amount: amount })
    (ok true)
  )
)

(define-public (claim-vested (upgrade-id uint))
  (let (
    (school tx-sender)
    (schedule (map-get? vesting-schedules { school: school, upgrade-id: upgrade-id }))
  )
    (asserts! (is-some schedule) (err ERR-UPGRADE-NOT-FOUND))
    (let ((data (unwrap! schedule (err ERR-UPGRADE-NOT-FOUND))))
      (let ((vested (try! (get-vested-amount school upgrade-id))))
        (asserts! (> vested u0) (err ERR-INSUFFICIENT-VESTED))
        (map-set vesting-schedules
          { school: school, upgrade-id: upgrade-id }
          (merge data {
            claimed-amount: (+ (get claimed-amount data) vested),
            last-claim-height: block-height
          })
        )
        (try! (contract-call? REWARD-DISTRIBUTION claim-vested-reward upgrade-id))
        (print { event: "vested-claimed", school: school, upgrade-id: upgrade-id, amount: vested })
        (ok vested)
      )
    )
  )
)

(define-public (set-default-cliff (blocks uint))
  (begin
    (asserts! (is-admin) (err ERR-NOT-AUTHORIZED))
    (asserts! (<= blocks u10000) (err ERR-INVALID-CLIFF))
    (var-set default-cliff blocks)
    (ok true)
  )
)

(define-public (set-default-duration (blocks uint))
  (begin
    (asserts! (is-admin) (err ERR-NOT-AUTHORIZED))
    (asserts! (and (> blocks u0) (<= blocks u50000)) (err ERR-INVALID-DURATION))
    (var-set default-duration blocks)
    (ok true)
  )
)

(define-public (update-schedule
  (school principal)
  (upgrade-id uint)
  (cliff uint)
  (duration uint)
)
  (let ((schedule (map-get? vesting-schedules { school: school, upgrade-id: upgrade-id })))
    (asserts! (is-admin) (err ERR-NOT-AUTHORIZED))
    (asserts! (is-some schedule) (err ERR-UPGRADE-NOT-FOUND))
    (asserts! (<= cliff u10000) (err ERR-INVALID-CLIFF))
    (asserts! (and (> duration u0) (<= duration u50000)) (err ERR-INVALID-DURATION))
    (let ((data (unwrap! schedule (err ERR-UPGRADE-NOT-FOUND))))
      (map-set vesting-schedules
        { school: school, upgrade-id: upgrade-id }
        (merge data {
          cliff-blocks: cliff,
          duration-blocks: duration
        })
      )
      (ok true)
    )
  )
)

(define-public (transfer-admin (new-admin principal))
  (begin
    (asserts! (is-admin) (err ERR-NOT-AUTHORIZED))
    (var-set admin new-admin)
    (ok true)
  )
)

(define-public (emergency-cancel (school principal) (upgrade-id uint))
  (let ((schedule (map-get? vesting-schedules { school: school, upgrade-id: upgrade-id })))
    (asserts! (is-admin) (err ERR-NOT-AUTHORIZED))
    (asserts! (is-some schedule) (err ERR-UPGRADE-NOT-FOUND))
    (map-delete vesting-schedules { school: school, upgrade-id: upgrade-id })
    (print { event: "vesting-cancelled", school: school, upgrade-id: upgrade-id })
    (ok true)
  )
)