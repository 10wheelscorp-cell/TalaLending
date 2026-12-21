import { X } from "lucide-react";
import { Button } from "./button";
import { createContext, useContext, useEffect, useId, useRef } from "react";
export const ModalFeedback = createContext<string | null>(null);
export function Modal({
  title,
  description,
  children,
  onClose,
  wide = false,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const feedback = useContext(ModalFeedback);
  useEffect(() => {
    const el = ref.current;
    el?.showModal();
    return () => el?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={heading}
      className={`modal ${wide ? "modal-wide" : ""}`}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <div className="modal-heading">
        <div>
          <h2 id={heading}>{title}</h2>
          {description && <p>{description}</p>}
        </div>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Close"
          onClick={onClose}
        >
          <X size={20} />
        </Button>
      </div>
      <div className="modal-body">
        {feedback && (
          <div className="warning-box" role="alert">
            {feedback}
          </div>
        )}
        {children}
      </div>
    </dialog>
  );
}
export function Field({
  label,
  children,
  wide = false,
}: {
  label: string;
  children: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <label className={`field ${wide ? "field-wide" : ""}`}>
      <span>{label}</span>
      {children}
    </label>
  );
}
export function Badge({ value }: { value: string }) {
  const classes: Record<string, string> = {
    "Fully Paid": "green",
    Active: "green",
    Upcoming: "blue",
    "Due Tomorrow": "yellow",
    "Due Today": "orange",
    Overdue: "red",
    "Partially Paid": "purple",
    Unpaid: "gray",
    Cancelled: "gray",
    Archived: "gray",
    Reversed: "red",
  };
  return (
    <span className={`badge badge-${classes[value] || "gray"}`}>
      <span className="badge-dot" />
      {value}
    </span>
  );
}
export function Empty({
  message = "No records to show.",
}: {
  message?: string;
}) {
  return <div className="empty">{message}</div>;
}
export function Table({
  headers,
  children,
}: {
  headers: string[];
  children: React.ReactNode;
}) {
  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            {headers.map((h, i) => (
              <th key={i}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
