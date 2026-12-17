import WebGMELean.Always

/-!
What `connect` means in every Modelica domain, and what follows from it alone. Connectors of type `P` have a potential (voltage, angle, position,
temperature, pressure ...) and a flow (current, torque, force, heat flow, mass flow ...). Joined connectors have the same potential, and
their flows add up to zero. The parts between the connectors play no role, so this holds for any of them, also those written by a user.
-/
namespace WebGMELean
open Lean.Grind

/-- Two connectors are joined when a chain of wires leads from one to the other. -/
inductive Joined {P : Type} (wired : P → P → Prop) : P → P → Prop
  | same (p) : Joined wired p p
  | wire {p q} : wired p q → Joined wired p q
  | back {p q} : Joined wired p q → Joined wired q p
  | chain {p q r} : Joined wired p q → Joined wired q r → Joined wired p r

theorem Joined.same_value {P K : Type} {wired : P → P → Prop} {u : P → K} (law : ∀ a b, wired a b → u a = u b) {a b : P}
    (h : Joined wired a b) : u a = u b := by
  induction h with
  | same => rfl
  | wire h => exact law _ _ h
  | back _ ih => exact ih.symm
  | chain _ _ h1 h2 => exact h1.trans h2

/-- The equations that `connect` makes at one moment: `potential` and `flow` of every connector. -/
structure Connected {P K : Type} [Numbers K] (connectors : List P) (wired : P → P → Prop) (nets : List (List P)) (potential flow : P → K) : Prop where
  grouped : nets.flatten.Perm connectors
  joined : ∀ net ∈ nets, ∀ a ∈ net, ∀ b ∈ net, Joined wired a b
  equal : ∀ a b, wired a b → potential a = potential b
  balance : ∀ net ∈ nets, sum net flow = 0

variable {P K : Type} [Numbers K] {connectors : List P} {wired : P → P → Prop} {nets : List (List P)} {u f : P → K}

theorem sum_flatten_zero {g : P → K} (each : ∀ net ∈ nets, sum net g = 0) : sum nets.flatten g = 0 := by
  induction nets with
  | nil => rfl
  | cons net rest ih =>
    rw [List.flatten_cons, sum_append, each net List.mem_cons_self, ih fun m hm => each m (List.mem_cons_of_mem _ hm)]; grind

/-- **Nothing is lost in the wiring**: all flows add up to zero. So heat, mass, charge and force balance over the whole model. -/
theorem Connected.conserves (c : Connected connectors wired nets u f) : sum connectors f = 0 := by
  rw [← sum_perm _ c.grouped]; exact sum_flatten_zero c.balance

/-- **Tellegen's theorem**, for any `w` that is equal at joined connectors: the potential, and also its rate of change, so that the
product is power in mechanics (speed times force) as well as in circuits (voltage times current). -/
theorem Connected.tellegen (c : Connected connectors wired nets u f) (w : P → K) (same : ∀ a b, wired a b → w a = w b) :
    sum connectors (fun p => w p * f p) = 0 := by
  rw [← sum_perm _ c.grouped]
  refine sum_flatten_zero fun net hn => ?_
  cases net with
  | nil => rfl
  | cons a rest =>
    have all : ∀ q ∈ a :: rest, w q = w a := fun q hq => (c.joined _ hn q hq a List.mem_cons_self).same_value same
    have factor : ∀ l : List P, (∀ q ∈ l, w q = w a) → sum l (fun q => w q * f q) = w a * sum l f := by
      intro l
      induction l with
      | nil => intro _; simp only [sum, List.foldr]; grind
      | cons q l ih =>
        intro h; have h1 := h q List.mem_cons_self; have h2 := ih fun r hr => h r (List.mem_cons_of_mem _ hr)
        simp only [sum, List.foldr] at *; rw [h2, h1]; grind
    rw [factor _ all, c.balance _ hn]; grind

theorem Connected.power (c : Connected connectors wired nets u f) : sum connectors (fun p => u p * f p) = 0 := c.tellegen u c.equal

/-! ## From what some connectors have to what the joined ones have -/

/-- One pass along the wires: an end without a number takes the number of the other end. -/
def spread [BEq P] (wires : List (P × P)) (known : List (P × Rat)) : List (P × Rat) :=
  wires.foldl (fun known w => match known.lookup w.1, known.lookup w.2 with
    | some q, none => (w.2, q) :: known
    | none, some q => (w.1, q) :: known
    | _, _ => known) known

/-- Passes until nothing is new. -/
def settle [BEq P] (wires : List (P × P)) : Nat → List (P × Rat) → List (P × Rat)
  | 0, known => known
  | rounds + 1, known => let more := spread wires known; if more.length = known.length then known else settle wires rounds more

theorem mem_of_lookup [BEq P] [LawfulBEq P] {p : P} {q : Rat} : ∀ {l : List (P × Rat)}, l.lookup p = some q → (p, q) ∈ l
  | [], h => by simp at h
  | (p', q') :: l, h => by
    rw [List.lookup_cons] at h
    by_cases e : p == p'
    · simp only [e] at h; cases h; rw [eq_of_beq e]; exact List.mem_cons_self
    · simp only [e] at h; exact List.mem_cons_of_mem _ (mem_of_lookup h)

theorem spread_sound [BEq P] [LawfulBEq P] {Good : P → Rat → Prop} {wires : List (P × P)} (same : ∀ w ∈ wires, ∀ q, Good w.1 q ↔ Good w.2 q) :
    ∀ {known : List (P × Rat)}, (∀ k ∈ known, Good k.1 k.2) → ∀ k ∈ spread wires known, Good k.1 k.2 := by
  induction wires with
  | nil => intro _ h; exact h
  | cons w rest ih =>
    intro known h
    simp only [spread, List.foldl_cons]
    refine ih (fun w hw => same w (List.mem_cons_of_mem _ hw)) ?_
    have hw := same w List.mem_cons_self
    split
    · rename_i q h1 _; intro k hk; rcases List.mem_cons.mp hk with rfl | hk
      · exact (hw q).mp (h _ (mem_of_lookup h1))
      · exact h k hk
    · rename_i q _ h2; intro k hk; rcases List.mem_cons.mp hk with rfl | hk
      · exact (hw q).mpr (h _ (mem_of_lookup h2))
      · exact h k hk
    · exact h

theorem settle_sound [BEq P] [LawfulBEq P] {Good : P → Rat → Prop} {wires : List (P × P)} (same : ∀ w ∈ wires, ∀ q, Good w.1 q ↔ Good w.2 q) :
    ∀ (rounds : Nat) {known : List (P × Rat)}, (∀ k ∈ known, Good k.1 k.2) → ∀ k ∈ settle wires rounds known, Good k.1 k.2
  | 0, _, h => h
  | rounds + 1, known, h => by
    simp only [settle]; split
    · exact h
    · exact settle_sound same rounds (spread_sound same h)

/-! ## Groups: parts that exchange nothing with the others -/

/-- A group of connectors; `none` is all of them. Data and not a function, so that it is computed once. -/
abbrev Group (P : Type) := Option (List (P × Rat))
def Group.has [BEq P] (g : Group P) (p : P) : Bool := match g with
  | none => true
  | some found => (found.lookup p).isSome

/-- The connectors that the ties lead to from `from_`. Should the search ever miss one, then all connectors, which is never wrong. -/
def group [BEq P] (ties : List (P × P)) (from_ : P) : Group P :=
  let found := settle ties ties.length [(from_, 0)]
  if (found.lookup from_).isSome && ties.all (fun t => (found.lookup t.1).isSome == (found.lookup t.2).isSome) then some found else none

theorem group_start [BEq P] (ties : List (P × P)) (p : P) : (group ties p).has p = true := by
  simp only [group]; split
  · rename_i h; exact (Bool.and_eq_true_iff.mp h).1
  · rfl

theorem group_closed [BEq P] (ties : List (P × P)) (p : P) : ∀ t ∈ ties, (group ties p).has t.1 = (group ties p).has t.2 := by
  intro t ht; simp only [group]; split
  · rename_i h; exact eq_of_beq (List.all_eq_true.mp (Bool.and_eq_true_iff.mp h).2 t ht)
  · rfl
end WebGMELean
