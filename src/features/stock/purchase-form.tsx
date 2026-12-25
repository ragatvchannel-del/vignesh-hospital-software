"use client";

import { Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { startTransition, useActionState, useState } from "react";
import { FormMessage } from "@/components/form-message";
import { formatMoney, parseMoney } from "@/features/billing/money";
import { createPurchase, type PurchaseDraft } from "./actions";
import { ExpiryInput } from "./forms";
import { monthToExpiry, plural } from "./rules";

type Option = { id: string; name: string };
type ItemOption = Option & { unit: string };
type Line = { key: number; itemId: string; batchNumber: string; expiry: string; quantity: string; cost: string };

const MATCHES_SHOWN = 8;

export function PurchaseForm({ suppliers, items, today }: { suppliers: Option[]; items: ItemOption[]; today: string }) {
  const [state, action, pending] = useActionState(createPurchase, undefined);
  const [invoice, setInvoice] = useState({ supplierId: "", invoiceNumber: "", invoiceDate: today, notes: "" });
  const [lines, setLines] = useState<Line[]>([]);
  const [search, setSearch] = useState("");
  const [problem, setProblem] = useState<string>();

  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = items.filter((item) => words.every((word) => item.name.toLowerCase().includes(word)));
  const itemOf = (line: Line) => items.find((item) => item.id === line.itemId)!;
  const amountOf = (line: Line) => (/^\d{1,7}$/.test(line.quantity) ? Number(line.quantity) : 0) * (parseMoney(line.cost || "0") ?? 0);
  const total = lines.reduce((sum, line) => sum + amountOf(line), 0);

  function add(item: ItemOption) {
    setLines((current) => [
      ...current,
      { key: Math.max(0, ...current.map((line) => line.key)) + 1, itemId: item.id, batchNumber: "", expiry: "", quantity: "", cost: "" },
    ]);
    setSearch("");
  }
  const update = (key: number, change: Partial<Line>) =>
    setLines((current) => current.map((line) => (line.key === key ? { ...line, ...change } : line)));

  function save() {
    if (!invoice.supplierId) return setProblem("Choose the supplier.");
    if (!invoice.invoiceNumber.trim()) return setProblem("Enter the invoice number.");
    for (const line of lines) {
      const name = itemOf(line).name;
      if (!line.batchNumber.trim()) return setProblem(`Enter the batch number for ${name}.`);
      if (!monthToExpiry(line.expiry)) return setProblem(`Enter the expiry month for ${name}, such as 05/2027.`);
      if (!/^\d{1,7}$/.test(line.quantity) || Number(line.quantity) < 1) return setProblem(`Enter the quantity of ${name} in whole units.`);
      if (parseMoney(line.cost) === null) return setProblem(`Enter the cost of one unit of ${name}, such as 2.50.`);
    }
    setProblem(undefined);
    const draft: PurchaseDraft = {
      ...invoice,
      lines: lines.map(({ itemId, batchNumber, expiry, quantity, cost }) => ({ itemId, batchNumber, expiry, quantity, cost })),
    };
    const form = new FormData();
    form.set("draft", JSON.stringify(draft));
    startTransition(() => action(form));
  }

  return (
    <div className="space-y-6">
      <section className="card grid gap-4 p-5 sm:grid-cols-2 sm:p-6 lg:grid-cols-4">
        <label className="label sm:col-span-2">
          Supplier
          <select className="field" value={invoice.supplierId} onChange={(e) => setInvoice({ ...invoice, supplierId: e.target.value })}>
            <option value="" disabled>Choose a supplier</option>
            {suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}
          </select>
        </label>
        <label className="label">
          Invoice number
          <input className="field uppercase" autoComplete="off" maxLength={40} value={invoice.invoiceNumber} onChange={(e) => setInvoice({ ...invoice, invoiceNumber: e.target.value })} />
        </label>
        <label className="label">
          Invoice date
          <input type="date" className="field" max={today} value={invoice.invoiceDate} onChange={(e) => setInvoice({ ...invoice, invoiceDate: e.target.value })} />
        </label>
        {suppliers.length === 0 && (
          <p className="text-sm text-muted sm:col-span-2 lg:col-span-4">
            No suppliers yet. <Link href="/stock/suppliers" className="link">Add a supplier</Link> first.
          </p>
        )}
      </section>

      <section className="card space-y-5 p-5 sm:p-6">
        <div>
          <label className="label">
            Add items from the invoice
            <input
              type="search"
              className="field"
              placeholder="Search stock items"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                e.preventDefault();
                if (search && matches[0]) add(matches[0]);
              }}
            />
          </label>
          {items.length === 0 ? (
            <p className="mt-3 text-sm text-muted">There are no stock items yet. <Link href="/stock/items/new" className="link">Add an item</Link> first.</p>
          ) : search && matches.length === 0 ? (
            <p className="mt-3 text-sm text-muted">Nothing matches. <Link href="/stock/items/new" className="link">Add a new item</Link></p>
          ) : (
            <div className="mt-3 flex flex-wrap gap-2">
              {matches.slice(0, MATCHES_SHOWN).map((item) => (
                <button key={item.id} type="button" onClick={() => add(item)} className="button-quiet h-auto min-h-10 py-2 text-left whitespace-normal">
                  <Plus size={16} aria-hidden className="shrink-0 text-brand" />{item.name}
                </button>
              ))}
              {matches.length > MATCHES_SHOWN && <p className="self-center text-sm text-muted">and {matches.length - MATCHES_SHOWN} more, type to search</p>}
            </div>
          )}
        </div>

        <ul className="divide-y divide-line border-y border-line">
          {lines.length === 0 && <li className="py-8 text-center text-muted">No items added yet.</li>}
          {lines.map((line) => {
            const item = itemOf(line);
            return (
              <li key={line.key} className="grid items-end gap-3 py-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_9.5rem_7rem_8rem_7rem_2.5rem]">
                <p className="self-center font-medium break-words sm:col-span-2 lg:col-span-1">{item.name}</p>
                <label className="label">Batch<input className="field uppercase" autoComplete="off" maxLength={40} value={line.batchNumber} onChange={(e) => update(line.key, { batchNumber: e.target.value })} /></label>
                <ExpiryInput value={line.expiry} onChange={(expiry) => update(line.key, { expiry })} />
                <label className="label">{plural(2, item.unit).replace(/^./, (c) => c.toUpperCase())}<input inputMode="numeric" className="field" autoComplete="off" value={line.quantity} onChange={(e) => update(line.key, { quantity: e.target.value })} /></label>
                <label className="label">Cost each (₹)<input inputMode="decimal" className="field" autoComplete="off" value={line.cost} onChange={(e) => update(line.key, { cost: e.target.value })} /></label>
                <p className="pb-2.5 font-medium tabular-nums lg:text-right">{formatMoney(amountOf(line))}</p>
                <button
                  type="button"
                  aria-label={`Remove ${item.name}`}
                  className="flex size-10 items-center justify-center justify-self-end rounded-lg text-danger hover:bg-danger-soft"
                  onClick={() => setLines(lines.filter((other) => other.key !== line.key))}
                >
                  <Trash2 size={18} aria-hidden />
                </button>
              </li>
            );
          })}
        </ul>

        <div className="grid items-end gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <label className="label">
            Notes (optional)
            <input className="field" autoComplete="off" maxLength={300} value={invoice.notes} onChange={(e) => setInvoice({ ...invoice, notes: e.target.value })} />
          </label>
          <div className="space-y-3">
            <p className="flex items-baseline justify-between">
              <span className="font-medium">Invoice total</span>
              <span className="text-3xl font-semibold tracking-tight tabular-nums">{formatMoney(total)}</span>
            </p>
            <p className="text-sm text-muted">Cost each is what one unit cost, with GST. Check the total matches the invoice.</p>
          </div>
        </div>
        <FormMessage error={problem ?? state?.error} />
        <div className="flex justify-end">
          <button type="button" onClick={save} className="button" disabled={pending || lines.length === 0}>
            {pending ? "Saving…" : "Save purchase and add to stock"}
          </button>
        </div>
      </section>
    </div>
  );
}
