/-!
# Coverage, proved once for every model

Many safety rules say that every item of one kind is covered by an item of another: every barrier is
carried out by a function, every requirement is traced to a function, every hazard is analyzed by a
bowtie. This file states coverage for any two kinds of items and any relation between them, and
proves what follows from it, so that a rule checked on one model carries these consequences.

* `Covered.without_iff`: removing a provider leaves uncovered exactly the items that it alone covers.
* `Covered.through`: coverage in steps adds up to coverage from end to end.
* `exactlyOne_iff`: an item with exactly one provider has one, and any two providers of it are the same.

There are no imports: only Lean's core library is used.
-/

namespace WebGMELean

variable {Item Provider Last : Type}

/-- Every item has a provider that covers it. A rule written as
`forall a in A: exists p in P: ...` is this statement as it stands. -/
def Covered (items : List Item) (providers : List Provider) (covers : Item → Provider → Prop) : Prop :=
  ∀ a ∈ items, ∃ p ∈ providers, covers a p

/-- `q` covers `a`, and no other provider does. -/
def OnlyCover (providers : List Provider) (covers : Item → Provider → Prop) (q : Provider) (a : Item) : Prop :=
  covers a q ∧ ∀ p ∈ providers, covers a p → p = q

namespace Covered

variable {items : List Item} {providers : List Provider} {covers : Item → Provider → Prop}

/-- **Removing a provider breaks exactly what it alone covered.** When everything is covered, an item
is left without a provider other than `q` exactly when `q` is its only cover. -/
theorem without_iff (covered : Covered items providers covers) (q : Provider) {a : Item}
    (a_in : a ∈ items) :
    (¬ ∃ p ∈ providers, p ≠ q ∧ covers a p) ↔ OnlyCover providers covers q a := by
  constructor
  · intro none_left
    have all_are_q : ∀ p ∈ providers, covers a p → p = q := fun p p_in covers_a =>
      Classical.byContradiction fun other => none_left ⟨p, p_in, other, covers_a⟩
    have ⟨p, p_in, covers_a⟩ := covered a a_in
    exact ⟨all_are_q p p_in covers_a ▸ covers_a, all_are_q⟩
  · intro ⟨_, all_are_q⟩ ⟨p, p_in, other, covers_a⟩
    exact other (all_are_q p p_in covers_a)

/-- A provider that is nobody's only cover can be removed. -/
theorem without (covered : Covered items providers covers) (q : Provider)
    (not_needed : ∀ a ∈ items, ¬ OnlyCover providers covers q a) :
    ∀ a ∈ items, ∃ p ∈ providers, p ≠ q ∧ covers a p := fun a a_in =>
  Classical.byContradiction fun none_left => not_needed a a_in ((covered.without_iff q a_in).mp none_left)

/-- More providers, or fewer items, never break coverage. -/
theorem mono {fewer : List Item} {more : List Provider} (covered : Covered items providers covers)
    (fewer_items : ∀ a ∈ fewer, a ∈ items) (more_providers : ∀ p ∈ providers, p ∈ more) :
    Covered fewer more covers := fun a a_in =>
  have ⟨p, p_in, covers_a⟩ := covered a (fewer_items a a_in)
  ⟨p, more_providers p p_in, covers_a⟩

/-- **Coverage in steps adds up.** If every item is covered by a provider, and every provider is in
turn covered, then every item is covered by way of some provider. -/
theorem through {lasts : List Last} {covers' : Provider → Last → Prop}
    (first : Covered items providers covers) (second : Covered providers lasts covers') :
    Covered items lasts fun a c => ∃ p ∈ providers, covers a p ∧ covers' p c := fun a a_in =>
  have ⟨p, p_in, covers_a⟩ := first a a_in
  have ⟨c, c_in, covers_p⟩ := second p p_in
  ⟨c, c_in, p, p_in, covers_a, covers_p⟩

/-- Covered by a provider of the first kind, or by one of the second kind. -/
def either {Other : Type} (covers : Item → Provider → Prop) (covers' : Item → Other → Prop) (a : Item) :
    Provider ⊕ Other → Prop
  | .inl p => covers a p
  | .inr q => covers' a q

/-- Providers of two kinds count as one list of providers, so the theorems above apply to a rule
written as `(exists p in P: ...) or (exists q in Q: ...)` too. -/
theorem of_or {Other : Type} {others : List Other} {covers' : Item → Other → Prop} :
    (∀ a ∈ items, (∃ p ∈ providers, covers a p) ∨ (∃ q ∈ others, covers' a q)) ↔
      Covered items (providers.map Sum.inl ++ others.map Sum.inr) (either covers covers') := by
  constructor
  · intro each a a_in
    cases each a a_in with
    | inl found =>
      have ⟨p, p_in, covers_a⟩ := found
      exact ⟨.inl p, List.mem_append_left _ (List.mem_map_of_mem _ p_in), covers_a⟩
    | inr found =>
      have ⟨q, q_in, covers_a⟩ := found
      exact ⟨.inr q, List.mem_append_right _ (List.mem_map_of_mem _ q_in), covers_a⟩
  · intro covered a a_in
    have ⟨either, either_in, covers_a⟩ := covered a a_in
    cases List.mem_append.mp either_in with
    | inl in_providers =>
      have ⟨p, p_in, is_p⟩ := List.mem_map.mp in_providers
      subst is_p
      exact Or.inl ⟨p, p_in, covers_a⟩
    | inr in_others =>
      have ⟨q, q_in, is_q⟩ := List.mem_map.mp in_others
      subst is_q
      exact Or.inr ⟨q, q_in, covers_a⟩

end Covered

/-! ## For one item

The same for a single item, as the theorems that webgme-lean generates for a rule need it: `P p` says
that p covers the item, and `Others` that something of another kind does. -/

/-- Without `q`, nothing covers the item exactly when `q` is its only cover. -/
theorem without_one {providers : List Provider} {P : Provider → Prop} (covered : ∃ p ∈ providers, P p)
    (q : Provider) :
    (¬ ∃ p ∈ providers, p ≠ q ∧ P p) ↔ P q ∧ ∀ p ∈ providers, P p → p = q :=
  Covered.without_iff (items := [()]) (covers := fun _ => P) (fun _ _ => covered) q
    (List.mem_singleton.mpr rfl)

/-- The same when the item may also be covered in other ways. -/
theorem without_one_or {providers : List Provider} {P : Provider → Prop} {Others : Prop}
    (covered : (∃ p ∈ providers, P p) ∨ Others) (q : Provider) :
    (¬ ((∃ p ∈ providers, p ≠ q ∧ P p) ∨ Others)) ↔
      (P q ∧ ∀ p ∈ providers, P p → p = q) ∧ ¬ Others := by
  constructor
  · intro none_left
    have no_others : ¬ Others := fun others => none_left (Or.inr others)
    have by_provider := covered.resolve_right no_others
    exact ⟨(without_one by_provider q).mp fun other => none_left (Or.inl other), no_others⟩
  · intro ⟨only, no_others⟩ still
    cases still with
    | inl other => exact (without_one ⟨other.choose, other.choose_spec.1, other.choose_spec.2.2⟩ q).mpr only other
    | inr others => exact no_others others

/-! ## No repeated value -/

/-- **A value that is never repeated identifies the item that has it.** -/
theorem same_value_same_item {Value : Type} {items : List Item} {value : Item → Value} :
    (items.map value).Nodup → ∀ x ∈ items, ∀ y ∈ items, value x = value y → x = y := by
  induction items with
  | nil => intro _ x x_in; cases x_in
  | cons first rest known =>
    intro distinct x x_in y y_in same
    have ⟨first_new, rest_distinct⟩ := List.pairwise_cons.mp distinct
    have differs : ∀ z ∈ rest, value first ≠ value z := fun z z_in =>
      first_new _ (List.mem_map_of_mem value z_in)
    cases List.mem_cons.mp x_in with
    | inl x_first =>
      cases List.mem_cons.mp y_in with
      | inl y_first => rw [x_first, y_first]
      | inr y_rest => rw [x_first] at same; exact absurd same (differs y y_rest)
    | inr x_rest =>
      cases List.mem_cons.mp y_in with
      | inl y_first => rw [y_first] at same; exact absurd same.symm (differs x x_rest)
      | inr y_rest => exact known rest_distinct x x_rest y y_rest same

/-! ## Exactly one -/

/-- `one x in T: P x`: exactly one entry of the list satisfies P. -/
def ExactlyOne (providers : List Provider) (P : Provider → Prop) [DecidablePred P] : Prop :=
  (providers.filter fun p => decide (P p)).length = 1

instance (providers : List Provider) (P : Provider → Prop) [DecidablePred P] :
    Decidable (ExactlyOne providers P) := by unfold ExactlyOne; infer_instance

/-- **Exactly one means one, and no second.** For a list without repetitions. -/
theorem exactlyOne_iff {providers : List Provider} {P : Provider → Prop} [DecidablePred P]
    (distinct : providers.Nodup) :
    ExactlyOne providers P ↔
      (∃ p ∈ providers, P p) ∧ ∀ p ∈ providers, ∀ q ∈ providers, P p → P q → p = q := by
  have mem : ∀ p, p ∈ providers.filter (fun p => decide (P p)) ↔ p ∈ providers ∧ P p := by
    intro p; simp [List.mem_filter]
  have nodup : (providers.filter fun p => decide (P p)).Nodup :=
    List.Pairwise.sublist (List.filter_sublist _) distinct
  unfold ExactlyOne
  generalize providers.filter (fun p => decide (P p)) = found at mem nodup
  constructor
  · intro is_one
    match found, is_one with
    | [only], _ =>
      have is_only : ∀ p ∈ providers, P p → p = only := fun p p_in holds =>
        List.mem_singleton.mp ((mem p).mpr ⟨p_in, holds⟩)
      exact ⟨⟨only, (mem only).mp (List.mem_singleton.mpr rfl)⟩, fun p p_in q q_in holds_p holds_q =>
        (is_only p p_in holds_p).trans (is_only q q_in holds_q).symm⟩
  · intro ⟨⟨p, p_in, holds⟩, no_second⟩
    match found, (mem p).mpr ⟨p_in, holds⟩ with
    | [_], _ => rfl
    | first :: second :: rest, _ =>
      have first_ok := (mem first).mp (List.mem_cons_self _ _)
      have second_ok := (mem second).mp (List.mem_cons_of_mem _ (List.mem_cons_self _ _))
      have same := no_second first first_ok.1 second second_ok.1 first_ok.2 second_ok.2
      exact absurd same ((List.pairwise_cons.mp nodup).1 second (List.mem_cons_self _ _))

end WebGMELean
