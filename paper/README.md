# CampusConnect IEEE Research Paper (LaTeX)

This folder contains the IEEE conference research paper for **CampusConnect: A Centralized College Club and Event Management Platform** written for compilation with standard IEEE `IEEEtran` LaTeX environments such as **Overleaf**.

## Directory Structure

```text
paper/
├── main.tex                  # Complete IEEEtran conference paper source
├── references.bib            # Verified BibTeX bibliography entries
├── README.md                 # Compilation instructions
└── figures/
    ├── fig_architecture.tex  # Fig. 1: Overall System Architecture (TikZ)
    ├── fig_roles.tex         # Fig. 2: Three-Role Interaction & Boundary Isolation (TikZ)
    ├── fig_registration.tex  # Fig. 3: Registration, Seat Lock & FIFO Waitlist Workflow (TikZ)
    ├── fig_payment.tex       # Fig. 4: Razorpay Payment Verification & Webhook Sequence (TikZ)
    ├── fig_refund.tex        # Fig. 5: Policy-Driven Cancellation & Automated Refund Workflow (TikZ)
    ├── fig_checkin_cert.tex  # Fig. 6: QR Ticket Check-In & Certificate Pipeline (TikZ)
    └── fig_er_diagram.tex    # Fig. 7: PostgreSQL Relational Schema ER Diagram (TikZ)
```

## Compiling on Overleaf (Recommended)

1. Compress the contents of the `paper/` folder (`main.tex`, `references.bib`, and `figures/`) into a `.zip` archive (or import via GitHub).
2. In Overleaf, choose **New Project -> Upload Project** and select the archive.
3. Verify compiler settings in the Overleaf left menu:
   - **Compiler:** `pdfLaTeX`
   - **Main document:** `main.tex`
4. Click **Recompile**. Overleaf automatically runs `pdflatex` + `bibtex` to resolve all `\ref{...}` cross-references, `\cite{...}` IEEE citations, and TikZ diagrams.
5. Before final submission, replace `[institutional-email@gat.ac.in]` in `main.tex` with the author's official institutional email address and populate the `[TBD]` values in Table IV after conducting live campus evaluation trials.

## Compiling Locally (TeX Live / MiKTeX)

Run the following sequence from inside the `paper/` directory:

```bash
pdflatex main.tex
bibtex main
pdflatex main.tex
pdflatex main.tex
```

`main.pdf` will be generated in `paper/`.
