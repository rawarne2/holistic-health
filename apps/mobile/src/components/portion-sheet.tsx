import {
  cookedEntryLabel,
  cookedFromDry,
  cupPortion,
  defaultPortion,
  dryFromCooked,
  INSTRUCTION_MAX,
  itemNutrients,
  lastPortion,
  logAgain,
  modeNames,
  nutrientsFor,
  parseCookedCups,
  portionText,
  rememberEditedPortion,
  resolveCookedKind,
  trayItemFromFood,
  withEditedNumbers,
  withEditedText,
  type EnteredAs,
  type Food,
  type Nutrients,
  type Per100,
  type Portion,
  type TrayItem,
} from '@hh/shared';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Keyboard, Modal, ScrollView, StyleSheet, TextInput, View, type ScrollViewInstance } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { Chip } from '@/components/chip';
import { FavoriteFoodButton } from '@/components/favorites/favorite-button';
import { FoodEditor } from '@/components/food-editor';
import { IconButton } from '@/components/icon-button';
import { NutrientSummary } from '@/components/nutrient-summary';
import { SheetHeader } from '@/components/sheet-header';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { newTrayKey } from '@/ctx/tray';
import { useSelectOnFocus } from '@/hooks/use-select-on-focus';
import { useTheme } from '@/hooks/use-theme';
import { ApiRequestError } from '@/lib/api';
import { foodPortions } from '@/lib/foods';
import { modifyItem } from '@/lib/match';

const trimNumber = (value: number) => String(Math.round(value * 10) / 10);

/** Every way to measure this food: its named portions, its serving, and 100 of its unit. */
function portionChoices(food: Food, portions: Portion[]): Portion[] {
  const choices = [...portions];
  if (food.serving_label && food.serving_amount) {
    choices.push({ label: food.serving_label, amount: food.serving_amount });
  }
  choices.push({ label: `100 ${food.basis_unit}`, amount: 100 });
  const seen = new Set<string>();
  return choices.filter((choice) => {
    const key = choice.label.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** A tray item as a food the portion sheet can edit. */
export function trayItemAsFood(item: TrayItem): Food {
  return {
    id: item.foodId ?? item.key,
    name: item.name,
    detail: item.detail,
    brand: item.brand,
    source: item.numbersFrom === 'database' ? 'usda_sr_legacy' : 'manual',
    basis_unit: item.basisUnit,
    ...item.per100,
    // No serving: the sheet offers the item's current label and amount as a portion itself.
    serving_label: null,
    serving_amount: null,
    label_photo_path: null,
    // The kind was settled when the item was added; 'none' stops it being guessed again.
    cooked_kind: item.cookedKind ?? 'none',
    is_mine: false,
    times_logged: 0,
    last_logged_at: null,
  };
}

/**
 * The sheet's result, keeping the original's origin: where its numbers came from, its capture, and its generic tag.
 * When you changed a captured item's portion, a later answer or re-match keeps the weight you set.
 */
export function keepOrigin(edited: TrayItem, original: TrayItem): TrayItem {
  const kept: TrayItem = {
    ...edited,
    foodId: original.foodId,
    numbersFrom: original.numbersFrom,
    ...(original.capture ? { capture: original.capture } : {}),
    ...(original.isGeneric ? { isGeneric: true } : {}),
  };
  const portionChanged =
    edited.amount !== original.amount ||
    edited.portionLabel !== original.portionLabel ||
    (edited.enteredAs ?? 'as_sold') !== (original.enteredAs ?? 'as_sold');
  return portionChanged ? rememberEditedPortion(kept) : kept;
}

/**
 * What you changed besides the portion, applied to the sheet's item: your name and detail, and,
 * when you typed any number, the numbers for the portion as yours. Origin is kept as in keepOrigin.
 */
export function finishEdit(edited: TrayItem, original: TrayItem, edits: { name: string; detail: string; numbersEdited: boolean }): TrayItem {
  const item = withEditedText(keepOrigin(edited, original), edits);
  return edits.numbersEdited ? withEditedNumbers(item, itemNutrients(item)) : item;
}

type Initial = { amount: number; portionLabel: string | null; key?: string; enteredAs?: EnteredAs };

/** The portion an `initial` amount was logged with, and how many; null for a cooked amount or a plain weight. */
function startingPortion(initial: Initial | null, food: Food, own: Portion[]) {
  if (!initial?.portionLabel || initial.enteredAs === 'cooked') return null;
  return lastPortion(initial.portionLabel, initial.amount, food.basis_unit, own);
}

/** Editing a tray item: what the sheet needs beyond choosing a portion. */
type Edit = {
  /** The item being edited, origin and all (the AI's revision, after an AI modify). */
  item: TrayItem;
  /** Revises `current` (the item as the sheet now shows it) as described; throws when it fails. */
  modify: (current: TrayItem, instruction: string) => Promise<void>;
  /** The item was revised by AI modify since the sheet opened. */
  revised: boolean;
};

type NumberField = keyof Nutrients;
const NUMBER_FIELDS: { field: NumberField; per100: keyof Per100; label: string }[] = [
  { field: 'kcal', per100: 'kcal_per_100', label: 'Calories (kcal)' },
  { field: 'protein_g', per100: 'protein_g_per_100', label: 'Protein (g)' },
  { field: 'carbs_g', per100: 'carbs_g_per_100', label: 'Carbs (g)' },
  { field: 'fat_g', per100: 'fat_g_per_100', label: 'Fat (g)' },
];

/** A typed number ("12.5", or "12,5" from a comma keyboard); NaN for blank or anything else. */
function readNumber(text: string): number {
  const trimmed = text.trim().replace(',', '.');
  return trimmed === '' ? Number.NaN : Number(trimmed);
}
const usable = (value: number) => Number.isFinite(value) && value >= 0;
const numberText = (field: NumberField, value: number) => (field === 'kcal' ? String(Math.round(value)) : String(value));

type Props = {
  food: Food | null;
  /** Start from this amount and label instead of the food's default (Recents, or editing a tray item). */
  initial?: Initial | null;
  /** Fetch the food's named portions. Off when the food has no database id (a tray item without one). */
  fetchPortions?: boolean;
  /** Something to know about the food first, such as what could not be saved with it. */
  note?: string | null;
  onClose: () => void;
  onDone: (item: TrayItem) => void;
};

/** Pick how much of a food you had, then add it to the tray (or update it there). One of your own can be changed first. */
export function PortionSheet({ food, initial = null, fetchPortions = true, note = null, onClose, onDone }: Props) {
  return (
    <Modal visible={food !== null} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      {food ? (
        <FoodSheet
          key={initial?.key ?? food.id}
          food={food}
          initial={initial}
          fetchPortions={fetchPortions}
          note={note}
          onClose={onClose}
          onDone={onDone}
        />
      ) : null}
    </Modal>
  );
}

function FoodSheet({
  food: opened,
  initial,
  fetchPortions,
  note,
  onClose,
  onDone,
}: { food: Food; initial: Initial | null; fetchPortions: boolean; note: string | null } & Pick<Props, 'onClose' | 'onDone'>) {
  // The food as you last saved it here.
  const [food, setFood] = useState(opened);
  // In this sheet and not a screen of its own, which would open behind it.
  const [editing, setEditing] = useState(false);
  if (editing) {
    return (
      <FoodEditor
        food={food}
        onClose={() => setEditing(false)}
        onSaved={(saved) => {
          setFood(saved);
          setEditing(false);
        }}
        onDeleted={onClose}
      />
    );
  }
  return (
    <PortionForm
      food={food}
      // The serving of your own food may have been corrected since you last logged it.
      initial={initial && food.is_mine ? logAgain(initial, food) : initial}
      fetchPortions={fetchPortions}
      note={note}
      onClose={onClose}
      onDone={onDone}
      onEditFood={food.is_mine && fetchPortions ? () => setEditing(true) : undefined}
    />
  );
}

/**
 * Edit a tray item: its portion, name, detail and numbers, or describe a change for AI modify to
 * apply. `onDone` gets the finished item, its origin kept; Cancel discards everything, AI changes included.
 */
export function ItemEditSheet({ item, onClose, onDone }: { item: TrayItem | null; onClose: () => void; onDone: (item: TrayItem) => void }) {
  return (
    <Modal visible={item !== null} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      {item ? <ItemEditor key={item.key} item={item} onClose={onClose} onDone={onDone} /> : null}
    </Modal>
  );
}

function ItemEditor({ item, onClose, onDone }: { item: TrayItem; onClose: () => void; onDone: (item: TrayItem) => void }) {
  // The item the form edits: the one you opened, or the AI's revision of it. A new revision
  // remounts the form, so every field starts again from it.
  const [base, setBase] = useState(item);
  const [revision, setRevision] = useState(0);

  async function modify(current: TrayItem, instruction: string) {
    const revised = await modifyItem(current, instruction);
    setBase(revised);
    setRevision((count) => count + 1);
  }

  return (
    <PortionForm
      key={revision}
      food={trayItemAsFood(base)}
      initial={{ amount: base.amount, portionLabel: base.portionLabel, key: base.key, enteredAs: base.enteredAs }}
      // A tray item without a database food has no named portions to fetch.
      fetchPortions={base.foodId !== null}
      edit={{ item: base, modify, revised: revision > 0 }}
      onClose={onClose}
      onDone={onDone}
    />
  );
}

function PortionForm({
  food,
  initial,
  fetchPortions,
  note = null,
  edit = null,
  onClose,
  onDone,
  onEditFood,
}: {
  food: Food;
  initial: Initial | null;
  fetchPortions: boolean;
  note?: string | null;
  edit?: Edit | null;
  onClose: () => void;
  onDone: (item: TrayItem) => void;
  /** Opens the food itself, for one of your own. */
  onEditFood?: () => void;
}) {
  const theme = useTheme();
  const portions = useQuery({
    queryKey: ['foods', 'portions', food.id],
    queryFn: () => foodPortions(food.id),
    enabled: fetchPortions,
  });

  const kind = resolveCookedKind(food.cooked_kind, food.name, food.kcal_per_100);
  // New items open cooked (how people measure); reopened ones in the mode they were entered in.
  const [mode, setMode] = useState<EnteredAs>(() => (kind ? (initial ? (initial.enteredAs ?? 'as_sold') : 'cooked') : 'as_sold'));
  const cooking = mode === 'cooked' && kind !== null;
  const firstPortion = (): Portion => (cooking && kind ? cupPortion(kind) : defaultPortion(food, []));

  const [portion, setPortion] = useState<Portion | null>(() => (initial ? null : firstPortion()));
  const [quantityText, setQuantityText] = useState('1');
  const count = useSelectOnFocus(quantityText);
  // Set once you pick a portion, switch mode, or edit a number; until then an `initial` amount and label are kept exactly.
  const [touched, setTouched] = useState(false);
  // What the amount field shows: cooked weight in Cooked mode, the label's own weight otherwise.
  const [amountText, setAmountText] = useState(() =>
    trimNumber(initial ? (cooking && kind ? cookedFromDry(kind, initial.amount) : initial.amount) : firstPortion().amount),
  );
  // Editing a tray item: its words, and its numbers per 100 (shown, and typed, for the portion).
  const [nameText, setNameText] = useState(food.name);
  const [detailText, setDetailText] = useState(food.detail ?? '');
  const [per100, setPer100] = useState<Per100>(() => ({
    kcal_per_100: food.kcal_per_100,
    protein_g_per_100: food.protein_g_per_100,
    carbs_g_per_100: food.carbs_g_per_100,
    fat_g_per_100: food.fat_g_per_100,
  }));
  // The number field you are typing in, as typed; the others show the numbers for the portion.
  const [typing, setTyping] = useState<{ field: NumberField; text: string } | null>(null);
  const [numbersEdited, setNumbersEdited] = useState(false);
  const [modifyOpen, setModifyOpen] = useState(false);
  const [instruction, setInstruction] = useState('');
  const [modifying, setModifying] = useState(false);
  const [modifyError, setModifyError] = useState<string | null>(null);

  useEffect(() => {
    // Never overwrite something you already changed (`initial` is a new object every render).
    if (touched) return;
    if (initial) {
      if (cooking && kind) {
        // "2 cups cooked (…)": preselect the cup so "How many" can be edited.
        const cups = initial.portionLabel ? parseCookedCups(initial.portionLabel) : null;
        if (cups !== null) {
          setPortion(cupPortion(kind));
          setQuantityText(String(cups));
        }
        return;
      }
      // Preselect the portion the starting label names ("3 large"), so "How many" can be edited.
      // The amount stays as it was: `untouched` below keeps it until something changes.
      const last = startingPortion(initial, food, portionChoices(food, portions.data ?? []));
      if (last) {
        setPortion(last.portion);
        setQuantityText(String(last.quantity));
      }
      return;
    }
    if (cooking) return; // the cup is already chosen
    // Once the food's named portions arrive, start from the first one ("1 large" beats "100 g").
    if (portions.data && portions.data.length > 0) {
      const first = defaultPortion(food, portions.data);
      setPortion(first);
      setQuantityText('1');
      setAmountText(trimNumber(first.amount));
    }
  }, [portions.data, food, initial, touched, cooking, kind]);

  const own = portionChoices(food, portions.data ?? []);
  const last = startingPortion(initial, food, own);
  // The portion you last used comes first, unless the food already has it.
  const asSold = last && !own.includes(last.portion) ? [last.portion, ...own] : own;
  const choices = cooking && kind ? [cupPortion(kind)] : asSold;
  const quantity = Number.parseFloat(quantityText);
  const untouched = initial !== null && !touched;
  const shown = Number.parseFloat(amountText);
  // The amount logged is always in the label's own (as sold) unit.
  const amount = untouched ? initial.amount : cooking && kind ? dryFromCooked(kind, shown) : shown;
  const valid = Number.isFinite(amount) && amount > 0;
  const nutrients = nutrientsFor(per100, valid ? amount : 0);
  const names = kind ? modeNames(kind) : null;
  const numbersValid = typing === null || usable(readNumber(typing.text));
  const canSave = valid && numbersValid && !modifying;

  function switchMode(next: EnteredAs) {
    if (next === mode || modifying) return;
    setTouched(true);
    setTyping(null);
    setMode(next);
    const first = next === 'cooked' && kind ? cupPortion(kind) : defaultPortion(food, portions.data ?? []);
    setPortion(first);
    setQuantityText('1');
    setAmountText(trimNumber(first.amount));
  }

  function choosePortion(next: Portion) {
    if (modifying) return;
    setTouched(true);
    setTyping(null);
    setPortion(next);
    const kept = quantity > 0 ? quantity : 1;
    setQuantityText(String(kept));
    setAmountText(trimNumber(next.amount * kept));
  }

  function changeQuantity(text: string) {
    count.cancel();
    setTouched(true);
    setTyping(null);
    setQuantityText(text);
    const next = Number.parseFloat(text);
    if (portion && Number.isFinite(next) && next > 0) {
      setAmountText(trimNumber(portion.amount * next));
    }
  }

  function changeAmount(text: string) {
    setTouched(true);
    setTyping(null);
    setAmountText(text);
    setPortion(null); // an exact amount typed by hand is no longer a named portion
  }

  // A number you type is for the portion; it is kept per 100, so a new portion scales it.
  function changeNumber(field: NumberField, per100Key: keyof Per100, text: string) {
    setTyping({ field, text });
    const value = readNumber(text);
    if (!valid || !usable(value)) return;
    setPer100((current) => ({ ...current, [per100Key]: (value / amount) * 100 }));
    setNumbersEdited(true);
  }

  /** The item as the sheet shows it, with the portion you chose. */
  function built(): TrayItem {
    const key = initial?.key ?? newTrayKey();
    const shownFood: Food = { ...food, ...per100 };
    if (untouched && initial.portionLabel) {
      return trayItemFromFood(shownFood, initial.amount, initial.portionLabel, key, mode);
    }
    if (cooking && kind) {
      const entry = portion && Number.isFinite(quantity) && quantity > 0 ? { cups: quantity } : { cookedAmount: shown };
      return trayItemFromFood(shownFood, amount, cookedEntryLabel(kind, entry, amount, food.basis_unit), key, 'cooked');
    }
    // With no usable count the amount is still the one shown, so the label says that instead.
    const label = portion && quantity > 0 ? portionText(portion.label, quantity) : `${trimNumber(amount)} ${food.basis_unit}`;
    return trayItemFromFood(shownFood, amount, label, key, 'as_sold');
  }

  /** The finished item: for a tray item, with your words and numbers and its origin kept. */
  function current(): TrayItem {
    const item = built();
    return edit ? finishEdit(item, edit.item, { name: nameText, detail: detailText, numbersEdited }) : item;
  }

  function done() {
    onDone(current());
  }

  async function submitModify() {
    const text = instruction.trim();
    if (!edit || text === '' || !canSave) return;
    Keyboard.dismiss();
    setModifying(true);
    setModifyError(null);
    try {
      // On success the editor remounts this form with the revised item.
      await edit.modify(current(), text);
    } catch (error) {
      setModifyError(error instanceof ApiRequestError ? error.message : "Couldn't apply that change. Try again.");
    } finally {
      setModifying(false);
    }
  }

  // The number fields sit near the end, so while one has the keyboard, scroll there: Add stays in sight above it.
  const scroll = useRef<ScrollViewInstance>(null);
  const typingNumber = useRef(false);
  useEffect(() => {
    const subscription = Keyboard.addListener('keyboardDidShow', () => {
      if (typingNumber.current) scroll.current?.scrollToEnd();
    });
    return () => subscription.remove();
  }, []);
  function focusNumber() {
    typingNumber.current = true;
    scroll.current?.scrollToEnd(); // the keyboard may already be up, from another field
  }
  function blurNumber() {
    typingNumber.current = false;
  }

  const inputStyle = [styles.input, { color: theme.text, backgroundColor: theme.backgroundElement }];

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea} edges={['left', 'right']}>
        <SheetHeader label="Cancel" onClose={onClose}>
          {/* Only a database food can be a favorite; an item logged without one, or being edited, is not that food. */}
          {fetchPortions && !edit ? (
            <View style={styles.actions}>
              {onEditFood ? (
                <IconButton
                  icon={{ ios: 'pencil', android: 'edit', web: 'edit' }}
                  label={`Change or delete ${food.name}`}
                  color="accent"
                  onPress={onEditFood}
                />
              ) : null}
              <FavoriteFoodButton food={food} />
            </View>
          ) : null}
        </SheetHeader>
        <ScrollView
          ref={scroll}
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          // The number pads have no Done key, so a drag closes them; the inset leaves room to scroll above them.
          keyboardDismissMode="on-drag"
          automaticallyAdjustKeyboardInsets>
          {note ? <ThemedText themeColor="textSecondary">{note}</ThemedText> : null}
          {edit ? (
            <View style={styles.block}>
              <View style={styles.field}>
                <ThemedText type="small" themeColor="textSecondary">
                  Name
                </ThemedText>
                <TextInput
                  style={inputStyle}
                  value={nameText}
                  onChangeText={setNameText}
                  editable={!modifying}
                  maxLength={200}
                  accessibilityLabel="Name"
                />
              </View>
              <View style={styles.field}>
                <ThemedText type="small" themeColor="textSecondary">
                  Detail
                </ThemedText>
                <TextInput
                  style={inputStyle}
                  value={detailText}
                  onChangeText={setDetailText}
                  editable={!modifying}
                  maxLength={500}
                  placeholder="e.g. whole wheat, toasted"
                  placeholderTextColor={theme.textSecondary}
                  accessibilityLabel="Detail"
                />
              </View>
              {food.brand ? <ThemedText themeColor="textSecondary">{food.brand}</ThemedText> : null}
              {edit.revised ? (
                <ThemedText type="small" themeColor="textSecondary">
                  Revised by AI. Check the fields, then Save.
                </ThemedText>
              ) : null}
            </View>
          ) : (
            <View style={styles.block}>
              <ThemedText type="subtitle">{food.name}</ThemedText>
              {food.detail || food.brand ? (
                <ThemedText themeColor="textSecondary">{[food.detail, food.brand].filter(Boolean).join(' · ')}</ThemedText>
              ) : null}
            </View>
          )}

          {edit ? (
            <View style={styles.block}>
              {modifyOpen ? (
                <>
                  <TextInput
                    style={[...inputStyle, styles.instruction]}
                    value={instruction}
                    onChangeText={setInstruction}
                    editable={!modifying}
                    multiline
                    maxLength={INSTRUCTION_MAX}
                    autoFocus
                    placeholder="Describe the change, e.g. 'it was a large bowl, made with whole milk'"
                    placeholderTextColor={theme.textSecondary}
                    accessibilityLabel="Describe the change"
                  />
                  <Button
                    label={modifying ? 'Applying…' : 'Apply change'}
                    disabled={modifying || instruction.trim() === '' || !canSave}
                    onPress={() => void submitModify()}
                  />
                  {modifying ? (
                    <ThemedText type="small" themeColor="textSecondary">
                      Re-estimating and finding the right food…
                    </ThemedText>
                  ) : null}
                  {modifyError ? <ThemedText themeColor="danger">{modifyError}</ThemedText> : null}
                </>
              ) : (
                <Button label="Change it with AI" icon="sparkles" kind="secondary" onPress={() => setModifyOpen(true)} />
              )}
            </View>
          ) : null}

          {names ? (
            <View style={styles.chips} accessibilityRole="tablist">
              <Chip role="tab" label={names.cooked} selected={cooking} onPress={() => switchMode('cooked')} />
              <Chip role="tab" label={names.asSold} selected={!cooking} onPress={() => switchMode('as_sold')} />
            </View>
          ) : null}

          <View style={styles.block}>
            <ThemedText type="smallBold">Portion</ThemedText>
            <View style={styles.chips}>
              {choices.map((choice) => (
                <Chip
                  key={choice.label}
                  label={choice.label}
                  selected={portion?.label === choice.label}
                  onPress={() => choosePortion(choice)}
                />
              ))}
            </View>
          </View>

          <View style={styles.fields}>
            <View style={styles.field}>
              <ThemedText type="small" themeColor="textSecondary">
                How many
              </ThemedText>
              <TextInput
                ref={count.ref}
                style={[...inputStyle, portion === null ? styles.locked : null]}
                value={quantityText}
                onChangeText={changeQuantity}
                // A tap and a digit replace the count: at once when this works, and just after when it does not.
                selectTextOnFocus
                onFocus={() => {
                  focusNumber();
                  count.select();
                }}
                onBlur={() => {
                  blurNumber();
                  count.cancel();
                }}
                keyboardType="decimal-pad"
                editable={portion !== null && !modifying}
                accessibilityLabel="How many portions"
              />
            </View>
            <View style={styles.field}>
              <ThemedText type="small" themeColor="textSecondary">
                {cooking && names ? `${names.cooked} weight (${food.basis_unit})` : `Amount (${food.basis_unit})`}
              </ThemedText>
              <TextInput
                style={inputStyle}
                value={amountText}
                onChangeText={changeAmount}
                onFocus={focusNumber}
                onBlur={blurNumber}
                keyboardType="decimal-pad"
                editable={!modifying}
                accessibilityLabel={cooking && names ? `${names.cooked} weight in ${food.basis_unit}` : `Amount in ${food.basis_unit}`}
              />
              {initial?.portionLabel && !initial.key ? (
                <ThemedText type="small" themeColor="textSecondary">
                  Last time: {initial.portionLabel}
                </ThemedText>
              ) : null}
            </View>
          </View>

          {edit ? (
            <View style={styles.block}>
              <ThemedText type="smallBold">For this portion</ThemedText>
              <View style={styles.numbers}>
                {NUMBER_FIELDS.map(({ field, per100: per100Key, label }) => (
                  <View key={field} style={styles.number}>
                    <ThemedText type="small" themeColor="textSecondary">
                      {label}
                    </ThemedText>
                    <TextInput
                      style={inputStyle}
                      value={typing?.field === field ? typing.text : numberText(field, nutrients[field])}
                      onFocus={() => {
                        focusNumber();
                        setTyping({ field, text: numberText(field, nutrients[field]) });
                      }}
                      // Focus can move before the old field's blur arrives: only clear your own text.
                      onBlur={() => {
                        blurNumber();
                        setTyping((current) => (current?.field === field ? null : current));
                      }}
                      onChangeText={(text) => changeNumber(field, per100Key, text)}
                      keyboardType="decimal-pad"
                      editable={valid && !modifying}
                      accessibilityLabel={label}
                    />
                  </View>
                ))}
              </View>
              {cooking && names && valid ? (
                <ThemedText type="small" themeColor="textSecondary">
                  Counted as {Math.round(amount)} {food.basis_unit} {names.asSold.toLowerCase()} from the label
                </ThemedText>
              ) : null}
            </View>
          ) : (
            <NutrientSummary nutrients={nutrients}>
              {cooking && names && valid ? (
                <ThemedText type="small" themeColor="textSecondary">
                  Counted as {Math.round(amount)} {food.basis_unit} {names.asSold.toLowerCase()} from the label
                </ThemedText>
              ) : null}
            </NutrientSummary>
          )}

          <Button label={edit ? 'Save' : initial?.key ? 'Update' : 'Add'} disabled={!canSave} onPress={done} />
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1 },
  content: { padding: Spacing.four, paddingTop: Spacing.two, gap: Spacing.four },
  actions: { flexDirection: 'row', gap: Spacing.four },
  block: { gap: Spacing.two },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  fields: { flexDirection: 'row', gap: Spacing.three },
  field: { flex: 1, gap: Spacing.one },
  input: { padding: Spacing.three, borderRadius: Spacing.three, fontSize: 16 },
  /** Waits for a portion to be chosen. */
  locked: { opacity: 0.5 },
  numbers: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.three },
  number: { flexBasis: '40%', flexGrow: 1, gap: Spacing.one },
  instruction: { minHeight: 80, textAlignVertical: 'top' },
});
