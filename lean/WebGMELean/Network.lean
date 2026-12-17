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
end WebGMELean
