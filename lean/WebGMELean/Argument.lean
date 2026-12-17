/-!
# Support in an argument, proved once for every model

An argument is a set of numbered items and arrows "x is supported by y". Some items are evidence.
This file says what it means for an item to be supported, gives a procedure that settles it, and
proves two things that hold for every argument:

* `supported_iff_bit`: the procedure is right, in both directions. A check that fails is therefore
  also a fact about the model, not a limit of the procedure.
* `supported_iff`: an item is supported exactly when nothing at or below it is left undeveloped and no
  chain of arrows at or below it runs in a circle.

There are no imports: only Lean's core library is used.
-/

namespace WebGMELean

structure Argument where
  /-- `(x, y)`: x is supported by y. -/
  arrows : List (Nat × Nat)
  evidence : List Nat
  deriving DecidableEq

namespace Argument

variable (a : Argument)

/-! ## The meaning -/

/-- x is evidence, or something is given in its support. -/
def Developed (x : Nat) : Prop :=
  x ∈ a.evidence ∨ ∃ y, (x, y) ∈ a.arrows

/-- x is developed, and everything given in its support is supported too. Because the definition is
inductive, support has to end somewhere: an item cannot be supported by way of itself. -/
inductive Supported : Nat → Prop where
  | intro {x : Nat} : a.Developed x → (∀ y, (x, y) ∈ a.arrows → Supported y) → Supported x

/-- A chain of one or more arrows leads from x to y. -/
inductive Reaches : Nat → Nat → Prop where
  | direct {x y : Nat} : (x, y) ∈ a.arrows → Reaches x y
  | onward {x y z : Nat} : (x, y) ∈ a.arrows → Reaches y z → Reaches x z

/-! ## The procedure -/

/-- What is given in support of x. -/
def below (x : Nat) : List Nat :=
  (a.arrows.filter fun arrow => arrow.1 == x).map fun arrow => arrow.2

/-- Can the support of x be followed to its end in fewer than `steps` arrows? -/
def within : Nat → Nat → Bool
  | 0, _ => false
  | steps + 1, x =>
    (a.evidence.contains x || !(a.below x).isEmpty) && (a.below x).all (within steps)

/-- Enough steps for any item: see `within_iff_supported`. -/
def enough : Nat := a.arrows.length + 2

/-! ## The procedure agrees with the meaning -/

variable {a}

theorem contains_iff {items : List Nat} {x : Nat} : items.contains x = true ↔ x ∈ items := by
  simp

theorem mem_below {x y : Nat} : y ∈ a.below x ↔ (x, y) ∈ a.arrows := by
  simp only [below, List.mem_map, List.mem_filter, beq_iff_eq]
  constructor
  · intro ⟨⟨from_, to_⟩, ⟨is_arrow, starts_at_x⟩, ends_at_y⟩
    simp only at starts_at_x ends_at_y
    rw [← starts_at_x, ← ends_at_y]
    exact is_arrow
  · intro is_arrow
    exact ⟨(x, y), ⟨is_arrow, rfl⟩, rfl⟩

/-- One round of the procedure, in words. -/
theorem within_succ {n x : Nat} :
    a.within (n + 1) x = true ↔ a.Developed x ∧ ∀ y, (x, y) ∈ a.arrows → a.within n y = true := by
  have developed : (a.evidence.contains x || !(a.below x).isEmpty) = true ↔ a.Developed x := by
    simp only [Developed, Bool.or_eq_true, contains_iff, ← mem_below]
    cases a.below x with
    | nil => simp
    | cons first rest =>
      constructor
      · intro _; exact Or.inr ⟨first, List.mem_cons_self⟩
      · intro _; exact Or.inr rfl
  simp only [within, Bool.and_eq_true, developed, List.all_eq_true, mem_below]

theorem supported_of_within : ∀ {n x : Nat}, a.within n x = true → a.Supported x := by
  intro n
  induction n with
  | zero => intro x yes; simp [within] at yes
  | succ n known =>
    intro x yes
    have ⟨developed, all_below⟩ := within_succ.mp yes
    exact .intro developed fun y arrow => known (all_below y arrow)

theorem within_more {n x : Nat} : a.within n x = true → a.within (n + 1) x = true := by
  induction n generalizing x with
  | zero => intro yes; simp [within] at yes
  | succ n known =>
    intro yes
    have ⟨developed, all_below⟩ := within_succ.mp yes
    exact within_succ.mpr ⟨developed, fun y arrow => known (all_below y arrow)⟩

theorem within_mono {n m x : Nat} (le : n ≤ m) (yes : a.within n x = true) : a.within m x = true := by
  induction le with
  | refl => exact yes
  | step _ known => exact within_more known

/-- One number of steps that is enough for every item of a list. -/
theorem common_steps (items : List Nat) :
    (∀ y ∈ items, ∃ n, a.within n y = true) → ∃ n, ∀ y ∈ items, a.within n y = true := by
  induction items with
  | nil => intro _; exact ⟨0, fun y in_nil => by cases in_nil⟩
  | cons first rest known =>
    intro each
    have ⟨n, first_ok⟩ := each first List.mem_cons_self
    have ⟨m, rest_ok⟩ := known fun y in_rest => each y (List.mem_cons_of_mem first in_rest)
    refine ⟨max n m, fun y y_in => ?_⟩
    cases List.mem_cons.mp y_in with
    | inl is_first => rw [is_first]; exact within_mono (Nat.le_max_left n m) first_ok
    | inr in_rest => exact within_mono (Nat.le_max_right n m) (rest_ok y in_rest)

theorem within_of_supported {x : Nat} (supported : a.Supported x) : ∃ n, a.within n x = true := by
  induction supported with
  | intro developed _ known =>
    have ⟨n, all_below⟩ := common_steps (a.below _) fun y y_below => known y (mem_below.mp y_below)
    exact ⟨n + 1, within_succ.mpr ⟨developed, fun y arrow => all_below y (mem_below.mpr arrow)⟩⟩

/-! ### `enough` steps are enough

Each round either settles another item or changes nothing, and once a round changes nothing, no later
round does. There are no more items to settle than there are arrows. -/

/-- The items arrows lead to. -/
def targets (a : Argument) : List Nat := a.arrows.map fun arrow => arrow.2

theorem mem_targets {x y : Nat} (arrow : (x, y) ∈ a.arrows) : y ∈ a.targets :=
  List.mem_map.mpr ⟨(x, y), arrow, rfl⟩

theorem filter_length_le {p q : Nat → Bool} (items : List Nat) (implies : ∀ y, p y = true → q y = true) :
    (items.filter p).length ≤ (items.filter q).length := by
  induction items with
  | nil => exact Nat.le_refl _
  | cons first rest known =>
    cases hp : p first with
    | true => simp [List.filter, hp, implies first hp]; exact known
    | false =>
      cases hq : q first with
      | true => simp [List.filter, hp, hq]; exact Nat.le_succ_of_le known
      | false => simp [List.filter, hp, hq]; exact known

theorem filter_length_lt {p q : Nat → Bool} (items : List Nat) (implies : ∀ y, p y = true → q y = true)
    {w : Nat} (w_in : w ∈ items) (not_p : p w = false) (is_q : q w = true) :
    (items.filter p).length < (items.filter q).length := by
  induction items with
  | nil => cases w_in
  | cons first rest known =>
    cases List.mem_cons.mp w_in with
    | inl is_first =>
      rw [is_first] at not_p is_q
      simp [List.filter, not_p, is_q]
      exact Nat.lt_succ_of_le (filter_length_le rest implies)
    | inr in_rest =>
      have rest_lt := known in_rest
      cases hp : p first with
      | true => simp [List.filter, hp, implies first hp]; exact rest_lt
      | false =>
        cases hq : q first with
        | true => simp [List.filter, hp, hq]; exact Nat.lt_succ_of_lt rest_lt
        | false => simp [List.filter, hp, hq]; exact rest_lt

/-- Round n + 1 settles nothing that round n had not settled. -/
def Settled (a : Argument) (n : Nat) : Prop :=
  ∀ y ∈ a.targets, a.within (n + 1) y = true → a.within n y = true

theorem settled_stays {n : Nat} (settled : a.Settled n) : ∀ m, n ≤ m → a.Settled m := by
  intro m le
  induction le with
  | refl => exact settled
  | step _ known =>
    intro y _ yes
    have ⟨developed, all_below⟩ := within_succ.mp yes
    exact within_succ.mpr ⟨developed, fun z arrow => known z (mem_targets arrow) (all_below z arrow)⟩

theorem settles_or_grows (n : Nat) :
    (∃ k, k < n ∧ a.Settled k) ∨ n ≤ (a.targets.filter (a.within n)).length := by
  induction n with
  | zero => exact Or.inr (Nat.zero_le _)
  | succ n known =>
    cases known with
    | inl earlier =>
      have ⟨k, lt, settled⟩ := earlier
      exact Or.inl ⟨k, Nat.lt_succ_of_lt lt, settled⟩
    | inr grown =>
      cases Classical.em (a.Settled n) with
      | inl settled => exact Or.inl ⟨n, Nat.lt_succ_self n, settled⟩
      | inr not_settled =>
        have ⟨w, w_new⟩ := Classical.not_forall.mp not_settled
        have ⟨w_in, w_changes⟩ := Classical.not_imp.mp w_new
        have ⟨now, not_before⟩ := Classical.not_imp.mp w_changes
        have more := filter_length_lt (p := a.within n) (q := a.within (n + 1)) a.targets
          (fun _ yes => within_more yes) w_in (Bool.eq_false_iff.mpr not_before) now
        exact Or.inr (Nat.lt_of_le_of_lt grown more)

theorem settled_in_time : a.Settled (a.arrows.length + 1) := by
  cases settles_or_grows (a := a) (a.arrows.length + 1) with
  | inl early =>
    have ⟨k, lt, settled⟩ := early
    exact settled_stays settled _ (Nat.le_of_lt lt)
  | inr grown =>
    have at_most := List.length_filter_le (a.within (a.arrows.length + 1)) a.targets
    simp only [targets, List.length_map] at grown at_most
    omega

theorem target_in_time {n y : Nat} (target : y ∈ a.targets) (yes : a.within n y = true) :
    a.within (a.arrows.length + 1) y = true := by
  have down : ∀ extra, a.within (a.arrows.length + 1 + extra) y = true →
      a.within (a.arrows.length + 1) y = true := by
    intro extra
    induction extra with
    | zero => exact id
    | succ extra known =>
      intro later
      exact known (settled_stays settled_in_time _ (Nat.le_add_right _ extra) y target later)
  exact down n (within_mono (Nat.le_add_left _ _) yes)

/-- **The procedure is right.** It says yes exactly for the supported items. -/
theorem within_iff_supported {x : Nat} : a.within a.enough x = true ↔ a.Supported x := by
  constructor
  · exact supported_of_within
  · intro supported
    cases supported with
    | intro developed all_below =>
      refine within_succ.mpr ⟨developed, fun y arrow => ?_⟩
      have ⟨_, yes⟩ := within_of_supported (all_below y arrow)
      exact target_in_time (mem_targets arrow) yes

/-! ## The same, for all items at once

`within` starts over for every item, which is too slow for thousands of them. Here the supported items are one number with a
bit for each, and it grows in rounds: an item joins when everything below it has joined. The kernel works on such
numbers directly, so a round costs one pass over the arrows. -/

section AllAtOnce
variable (a : Argument)

/-- The set of the numbers f gives, one bit each, for up to 2 ^ depth items; and the items left over.
Halving keeps the nesting shallow. -/
def gather {α : Type} (f : α → Nat) : Nat → List α → Nat × List α
  | 0, [] => (0, [])
  | 0, x :: rest => (f x, rest)
  | depth + 1, items =>
    match gather f depth items with
    | (left, rest) => match gather f depth rest with
      | (right, rest') => (left ||| right, rest')

def bits {α : Type} (f : α → Nat) (items : List α) : Nat := (gather f (items.length.log2 + 1) items).1

theorem gather_spec {α : Type} (f : α → Nat) (i : Nat) : ∀ (depth : Nat) (items : List α),
    ((gather f depth items).1.testBit i = true ↔ ∃ x ∈ items.take (2 ^ depth), (f x).testBit i = true) ∧
    (gather f depth items).2 = items.drop (2 ^ depth)
  | 0, [] => by simp [gather]
  | 0, x :: rest => by simp [gather]
  | depth + 1, items => by
    have one := gather_spec f i depth items
    have two := gather_spec f i depth (gather f depth items).2
    simp only [gather]
    constructor
    · rw [Nat.testBit_or, Bool.or_eq_true, one.1, two.1, one.2, Nat.pow_succ, Nat.mul_two, List.take_add]
      simp only [List.mem_append, or_and_right, exists_or]
    · rw [two.2, one.2, List.drop_drop, Nat.pow_succ, Nat.mul_two]

theorem bits_spec {α : Type} (f : α → Nat) (items : List α) (i : Nat) :
    (bits f items).testBit i = true ↔ ∃ x ∈ items, (f x).testBit i = true := by
  have h := (gather_spec f i (items.length.log2 + 1) items).1
  rwa [List.take_of_length_le (Nat.le_of_lt Nat.lt_log2_self)] at h

/-- The developed items. -/
def developed : Nat := bits (fun x => 1 <<< x) a.evidence ||| bits (fun arrow => 1 <<< arrow.1) a.arrows

/-- The items with something below them that is not in the set. -/
def openItems (set : Nat) : Nat := bits (fun arrow => bif set.testBit arrow.2 then 0 else 1 <<< arrow.1) a.arrows

/-- One round: the developed items with everything below them in the set. -/
def round (dev set : Nat) : Nat := dev ^^^ (dev &&& a.openItems set)

theorem bit_iff {x i : Nat} : (1 <<< x).testBit i = true ↔ x = i := by
  rw [Nat.one_shiftLeft, Nat.testBit_two_pow]; simp

theorem developed_spec {x : Nat} : a.developed.testBit x = true ↔ a.Developed x := by
  simp only [developed, Nat.testBit_or, Bool.or_eq_true, bits_spec, bit_iff, Developed]
  constructor
  · rintro (⟨y, h, rfl⟩ | ⟨⟨y, z⟩, h, rfl⟩)
    · exact .inl h
    · exact .inr ⟨z, h⟩
  · rintro (h | ⟨z, h⟩)
    · exact .inl ⟨x, h, rfl⟩
    · exact .inr ⟨(x, z), h, rfl⟩

theorem openItemsspec {set x : Nat} : (a.openItems set).testBit x = true ↔ ∃ y, (x, y) ∈ a.arrows ∧ set.testBit y = false := by
  simp only [openItems, bits_spec]
  constructor
  · rintro ⟨⟨z, y⟩, h, hb⟩
    cases hy : set.testBit y with
    | true => simp [hy] at hb
    | false => simp only [hy, Bool.cond_false, bit_iff] at hb; subst hb; exact ⟨y, h, hy⟩
  · rintro ⟨y, h, hy⟩
    exact ⟨(x, y), h, by simp [hy]⟩

theorem round_spec {set x : Nat} : (a.round a.developed set).testBit x = true ↔
    a.Developed x ∧ ∀ y, (x, y) ∈ a.arrows → set.testBit y = true := by
  rw [← developed_spec]
  have o := a.openItemsspec (set := set) (x := x)
  simp only [round, Nat.testBit_xor, Nat.testBit_and]
  cases hd : a.developed.testBit x <;> cases ho : (a.openItems set).testBit x <;> simp only [ho] at o ⊢ <;> simp at o ⊢
  · intro y h
    have := o y h; simpa using this
  · obtain ⟨y, h, hy⟩ := o
    exact ⟨y, h, by simp [hy]⟩

/-- Rounds until nothing changes. -/
def rounds (dev : Nat) : Nat → Nat → Nat
  | 0, set => set
  | fuel + 1, set => bif Nat.beq (a.round dev set) set then set else rounds dev fuel (a.round dev set)

theorem rounds_sound : ∀ (fuel set : Nat), (∀ x, set.testBit x = true → a.Supported x) →
    ∀ x, (a.rounds a.developed fuel set).testBit x = true → a.Supported x
  | 0, _, h => h
  | fuel + 1, set, h => by
    unfold rounds
    cases Nat.beq (a.round a.developed set) set with
    | true => exact h
    | false => exact rounds_sound fuel _ fun x hx =>
        let ⟨dev, all⟩ := a.round_spec.mp hx; .intro dev fun y hy => h y (all y hy)

def supportedSet : Nat := a.rounds a.developed (a.arrows.length + 2) 0

theorem mem_of_closed {set : Nat} (closed : a.round a.developed set = set) {x : Nat} (h : a.Supported x) :
    set.testBit x = true := by
  induction h with
  | intro dev _ ih => rw [← closed]; exact a.round_spec.mpr ⟨dev, ih⟩

/-- The set is closed after enough rounds; checked, not proved. -/
def settled : Bool := Nat.beq (a.round a.developed a.supportedSet) a.supportedSet

theorem supported_iff_bit (h : a.settled = true) {x : Nat} : a.supportedSet.testBit x = true ↔ a.Supported x :=
  ⟨a.rounds_sound _ _ (by simp) x, a.mem_of_closed (Nat.eq_of_beq_eq_true h)⟩

instance (x : Nat) : Decidable (a.Supported x) :=
  if h : a.settled = true then decidable_of_iff _ (a.supported_iff_bit h)
  else decidable_of_iff _ within_iff_supported

end AllAtOnce

/-! ## What support amounts to -/

theorem Reaches.trans {x y z : Nat} (first : a.Reaches x y) (second : a.Reaches y z) : a.Reaches x z := by
  induction first with
  | direct arrow => exact .onward arrow second
  | onward arrow _ known => exact .onward arrow (known second)

theorem Supported.developed {x : Nat} : a.Supported x → a.Developed x
  | .intro developed _ => developed

theorem Supported.down {x y : Nat} (supported : a.Supported x) (path : a.Reaches x y) : a.Supported y := by
  induction path with
  | direct arrow => cases supported with | intro _ all_below => exact all_below _ arrow
  | onward arrow _ known => cases supported with | intro _ all_below => exact known (all_below _ arrow)

/-- **No circular claims.** -/
theorem Supported.not_circular {x : Nat} (supported : a.Supported x) : ¬ a.Reaches x x := by
  induction supported with
  | intro _ _ known =>
    intro circle
    cases circle with
    | direct arrow => exact known _ arrow (.direct arrow)
    | onward arrow back => exact known _ arrow (back.trans (.direct arrow))

/-- **Support ends in evidence.** -/
theorem Supported.reaches_evidence {x : Nat} (supported : a.Supported x) :
    ∃ e ∈ a.evidence, e = x ∨ a.Reaches x e := by
  induction supported with
  | intro developed _ known =>
    cases developed with
    | inl is_evidence => exact ⟨_, is_evidence, Or.inl rfl⟩
    | inr has_support =>
      have ⟨y, arrow⟩ := has_support
      have ⟨e, is_evidence, at_or_below⟩ := known y arrow
      refine ⟨e, is_evidence, Or.inr ?_⟩
      cases at_or_below with
      | inl is_y => rw [is_y]; exact .direct arrow
      | inr path => exact .onward arrow path

/-- Walk down from x, remembering the items passed. Without a circle, no item is passed twice, so the
walk ends. -/
theorem supported_of_walk (left : Nat) : ∀ (passed : List Nat) (x : Nat),
    (a.targets.filter fun y => !passed.contains y).length ≤ left →
    (∀ p ∈ passed, p = x ∨ a.Reaches p x) →
    a.Developed x → (∀ y, a.Reaches x y → a.Developed y) →
    ¬ a.Reaches x x → (∀ y, a.Reaches x y → ¬ a.Reaches y y) → a.Supported x := by
  induction left with
  | zero =>
    intro passed x none_left all_lead developed _ no_circle _
    refine .intro developed fun y arrow => ?_
    have y_passed : y ∈ passed := by
      cases h : passed.contains y with
      | true => exact contains_iff.mp h
      | false =>
        have : y ∈ a.targets.filter fun y => !passed.contains y :=
          List.mem_filter.mpr ⟨mem_targets arrow, by show (!passed.contains y) = true; rw [h]; rfl⟩
        have := List.length_pos_of_mem this
        omega
    cases all_lead y y_passed with
    | inl is_x => rw [is_x] at arrow; exact absurd (.direct arrow) no_circle
    | inr back => exact absurd (.onward arrow back) no_circle
  | succ left known =>
    intro passed x few_left all_lead developed developed_below no_circle no_circle_below
    refine .intro developed fun y arrow => ?_
    have y_new : passed.contains y = false := by
      cases h : passed.contains y with
      | false => rfl
      | true =>
        cases all_lead y (contains_iff.mp h) with
        | inl is_x => rw [is_x] at arrow; exact absurd (.direct arrow) no_circle
        | inr back => exact absurd (.onward arrow back) no_circle
    have fewer := filter_length_lt (p := fun z => !(y :: passed).contains z)
      (q := fun z => !passed.contains z) a.targets
      (fun z yes => by
        simp only [List.contains_cons, Bool.not_eq_true', Bool.or_eq_false_iff] at yes ⊢
        exact yes.2)
      (mem_targets arrow) (by simp) (by show (!passed.contains y) = true; rw [y_new]; rfl)
    refine known (y :: passed) y (by omega) (fun p p_in => ?_) (developed_below y (.direct arrow))
      (fun z path => developed_below z (.onward arrow path)) (no_circle_below y (.direct arrow))
      (fun z path => no_circle_below z (.onward arrow path))
    cases List.mem_cons.mp p_in with
    | inl is_y => exact Or.inl is_y
    | inr in_passed =>
      cases all_lead p in_passed with
      | inl is_x => rw [is_x]; exact Or.inr (.direct arrow)
      | inr path => exact Or.inr (path.trans (.direct arrow))

/-- **M1.** An item is supported exactly when nothing at or below it is undeveloped and there is no
circle at or below it. The right-hand side is what a reviewer looks for by hand. -/
theorem supported_iff {x : Nat} :
    a.Supported x ↔
      (a.Developed x ∧ ∀ y, a.Reaches x y → a.Developed y) ∧
      (¬ a.Reaches x x ∧ ∀ y, a.Reaches x y → ¬ a.Reaches y y) := by
  constructor
  · intro supported
    exact ⟨⟨supported.developed, fun _ path => (supported.down path).developed⟩,
      ⟨supported.not_circular, fun _ path => (supported.down path).not_circular⟩⟩
  · intro ⟨⟨developed, developed_below⟩, ⟨no_circle, no_circle_below⟩⟩
    exact supported_of_walk _ [x] x (Nat.le_refl _) (fun p p_in => Or.inl (List.mem_singleton.mp p_in))
      developed developed_below no_circle no_circle_below

/-! ## Where the trouble is

For messages only: nothing is proved about these, and no theorem uses them. One undeveloped claim
leaves every claim above it unsupported, so a list of all unsupported claims hides the cause. -/

/-- The set, and everything that arrows lead to from it. -/
def spread : Nat → Nat → Nat
  | 0, set => set
  | fuel + 1, set =>
    let next := set ||| bits (fun arrow => bif set.testBit arrow.1 then 1 <<< arrow.2 else 0) a.arrows
    if next = set then set else spread fuel next

/-- The unsupported items at or below `items` that are the cause: nothing below them is unsupported
except `missing` (the end of an arrow that leads nowhere), or they lie on a circle. Items are numbered below `missing`. -/
def faults (missing : Nat) (items : List Nat) : List Nat :=
  let supported := a.supportedSet
  let seen := a.spread a.arrows.length (bits (fun x => 1 <<< x) items)
  ((List.range missing).filter fun x => seen.testBit x && !supported.testBit x).filter fun x =>
    ((a.below x).all fun y => y == missing || supported.testBit y) ||
      (a.spread a.arrows.length (bits (fun y => 1 <<< y) (a.below x))).testBit x

end Argument
end WebGMELean
