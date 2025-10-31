;; school-registry.clar
(define-constant ERR-NOT-AUTHORIZED u300)
(define-constant ERR-SCHOOL-EXISTS u301)
(define-constant ERR-SCHOOL-NOT-FOUND u302)
(define-constant ERR-INVALID-NAME u303)
(define-constant ERR-INVALID-LOCATION u304)
(define-constant ERR-INVALID-CONTACT u305)
(define-constant ERR-INVALID-STATUS u306)
(define-constant ERR-MAX-SCHOOLS-REACHED u307)

(define-constant MAX-SCHOOLS u10000)
(define-constant RURAL-LOCATION-KEY "rural")

(define-map schools
  principal
  {
    name: (string-utf8 100),
    location: (string-utf8 100),
    contact: (string-utf8 100),
    registered-at: uint,
    status: bool,
    is-rural: bool,
    upgrade-count: uint
  }
)

(define-map school-names
  (string-utf8 100)
  principal
)

(define-data-var school-counter uint u0)
(define-data-var admin principal tx-sender)

(define-read-only (is-registered (school principal))
  (ok (is-some (map-get? schools school)))
)

(define-read-only (get-school (school principal))
  (map-get? schools school)
)

(define-read-only (get-school-by-name (name (string-utf8 100)))
  (map-get? school-names name)
)

(define-read-only (get-total-schools)
  (ok (var-get school-counter))
)

(define-private (is-admin)
  (is-eq tx-sender (var-get admin))
)

(define-private (validate-name (name (string-utf8 100)))
  (and (> (len name) u0) (<= (len name) u100))
)

(define-private (validate-location (location (string-utf8 100)))
  (and (> (len location) u0) (<= (len location) u100))
)

(define-private (validate-contact (contact (string-utf8 100)))
  (and (> (len contact) u0) (<= (len contact) u100))
)

(define-private (is-rural-location (location (string-utf8 100)))
  (is-eq location RURAL-LOCATION-KEY)
)

(define-public (register-school
  (name (string-utf8 100))
  (location (string-utf8 100))
  (contact (string-utf8 100))
)
  (let (
    (school tx-sender)
    (existing-school (map-get? schools school))
    (existing-name (map-get? school-names name))
    (counter (var-get school-counter))
  )
    (asserts! (is-none existing-school) (err ERR-SCHOOL-EXISTS))
    (asserts! (is-none existing-name) (err ERR-SCHOOL-EXISTS))
    (asserts! (< counter MAX-SCHOOLS) (err ERR-MAX-SCHOOLS-REACHED))
    (asserts! (validate-name name) (err ERR-INVALID-NAME))
    (asserts! (validate-location location) (err ERR-INVALID-LOCATION))
    (asserts! (validate-contact contact) (err ERR-INVALID-CONTACT))
    (let ((is-rural (is-rural-location location)))
      (map-set schools school
        {
          name: name,
          location: location,
          contact: contact,
          registered-at: block-height,
          status: true,
          is-rural: is-rural,
          upgrade-count: u0
        }
      )
      (map-set school-names name school)
      (var-set school-counter (+ counter u1))
      (print { event: "school-registered", school: school, name: name, is-rural: is-rural })
      (ok true)
    )
  )
)

(define-public (update-school
  (name (string-utf8 100))
  (location (string-utf8 100))
  (contact (string-utf8 100))
)
  (let (
    (school tx-sender)
    (current (map-get? schools school))
  )
    (asserts! (is-some current) (err ERR-SCHOOL-NOT-FOUND))
    (let ((data (unwrap! current (err ERR-SCHOOL-NOT-FOUND))))
      (asserts! (validate-name name) (err ERR-INVALID-NAME))
      (asserts! (validate-location location) (err ERR-INVALID-LOCATION))
      (asserts! (validate-contact contact) (err ERR-INVALID-CONTACT))
      (let ((old-name (get name data)))
        (if (not (is-eq old-name name))
          (begin
            (map-delete school-names old-name)
            (map-set school-names name school)
          )
          true
        )
      )
      (map-set schools school
        (merge data
          {
            name: name,
            location: location,
            contact: contact,
            is-rural: (is-rural-location location)
          }
        )
      )
      (print { event: "school-updated", school: school })
      (ok true)
    )
  )
)

(define-public (deactivate-school (school principal))
  (begin
    (asserts! (is-admin) (err ERR-NOT-AUTHORIZED))
    (match (map-get? schools school)
      data
        (begin
          (map-set schools school (merge data { status: false }))
          (print { event: "school-deactivated", school: school })
          (ok true)
        )
      (err ERR-SCHOOL-NOT-FOUND)
    )
  )
)

(define-public (reactivate-school (school principal))
  (begin
    (asserts! (is-admin) (err ERR-NOT-AUTHORIZED))
    (match (map-get? schools school)
      data
        (begin
          (map-set schools school (merge data { status: true }))
          (print { event: "school-reactivated", school: school })
          (ok true)
        )
      (err ERR-SCHOOL-NOT-FOUND)
    )
  )
)

(define-public (increment-upgrade-count (school principal))
  (begin
    (asserts! (or (is-admin) (is-eq tx-sender .upgrade-verification)) (err ERR-NOT-AUTHORIZED))
    (match (map-get? schools school)
      data
        (begin
          (map-set schools school (merge data { upgrade-count: (+ (get upgrade-count data) u1) }))
          (ok true)
        )
      (err ERR-SCHOOL-NOT-FOUND)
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