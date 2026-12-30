# Enterprise Procurement Process Transformation

**[Open the live demo](https://abhinav322.github.io/enterprise-procurement-business-analysis/)**: watch 409 purchase requests move through approval, then sit at each desk and run the process yourself. Nothing to install.

First time here? **[Take the 1-minute guided tour](https://abhinav322.github.io/enterprise-procurement-business-analysis/#tour)**.

[![Slips piling up on seven desks in the live demo](docs/preview.png)](https://abhinav322.github.io/enterprise-procurement-business-analysis/)

A business analysis project from first problem to working software: requirements, process models, SQL, Power BI, a tested API and full traceability. The company, Meridian Global Services, is fictional and all data is synthetic.

## The question and the answer

**Where do purchase requests get stuck?** At the reporting date, 9 November 2026:

| Finding | Result |
| --- | ---: |
| Approvals waiting | 65, of which 59 for more than 48 hours |
| Waiting with the Department Manager | 50 of 65 |
| Average time for one approval | 61.2 hours |
| Orders delivered on time | 245 of 300 (81.7%) |
| Invoices that do not match the order or receipt | 44 of 300 (14.7%) |
| Value of orders issued | ₹4,59,75,600 across 305 orders |

**What I recommend:** a queue that shows how long each approval has waited, a vendor delivery scorecard, and a clear way to assign and close invoice mismatches. The queue and the mismatch workflow are built here. Targets and how to measure them are in the [business impact report](12_Business_Impact/12_Business_Impact_and_Recommendations.docx).

## What I did

1. **Defined the problem** with a [project charter](01_Business_Discovery/01_Project_Charter.docx), [stakeholder analysis](02_Stakeholder_Analysis/02_Stakeholder_Analysis_and_Elicitation_Plan.docx) and [business requirements](03_Business_Requirements/03_Business_Requirements_Document.docx).
2. **Specified the solution** in [12 functional requirements](04_Functional_Requirements/04_Functional_Requirements_Document.docx), with [AS-IS](05_Process_Modelling/05_AS_IS_Process.png) and [TO-BE](05_Process_Modelling/05_TO_BE_Process.png) process maps and a [data model](06_Database_Design/06_Procurement_ERD.png).
3. **Analysed the data** with [eight SQL questions](07_SQL_Business_Analysis/07_SQL_Results.md) and a [Power BI dashboard](08_PowerBI_Dashboard/Meridian_Dashboard_Overview.png).
4. **Built and tested a prototype**: a [FastAPI service](09_System_Design/api/README.md) with 45 automated tests, and the live demo.
5. **Linked it all together** in a [traceability matrix](11_Requirements_Traceability/11_Requirements_Traceability_Matrix.xlsx) and a [test pack](10_UAT_and_Testing/10_UAT_Test_Cases_and_Execution_Log.docx).

One requirement followed from start to finish:

| Business need | Requirement | Built as | Checked by |
| --- | --- | --- | --- |
| BR-04: managers can see ageing approvals | FR-07: flag a stage after 48 hours | `GET /api/approvals/pending` | 48 hours is not late, 49 hours is (UAT-11) |

## Process

![TO-BE procurement process in five lanes](05_Process_Modelling/05_TO_BE_Process.png)

Editable versions of both process maps are in [draw.io format](05_Process_Modelling/05_Procurement_Process_Models.drawio).

**Approval rules:** up to ₹50,000 needs the Department Manager. Up to ₹2,50,000 also needs the Finance Controller. Above that also needs the Head of Procurement.

## System

![What is built and what production would still need](09_System_Design/09_System_Architecture.png)

## Dashboard

![Power BI dashboard with six KPIs, four charts and three filters](08_PowerBI_Dashboard/Meridian_Dashboard_Overview.png)

Open the [Power BI file](08_PowerBI_Dashboard/Meridian_Procurement_Analytics.pbix) in Power BI Desktop. If it cannot refresh, point its data sources to your copy of [`powerbi_import`](07_SQL_Business_Analysis/powerbi_import/).

## Run it yourself

You need Python 3.10 or newer. From the repository root:

```powershell
python -m pip install -r requirements-dev.txt

# Run the tests
python -m pytest 09_System_Design/api/tests

# Start the API, then open http://127.0.0.1:8000/docs
Set-Location 09_System_Design/api
python setup_demo.py
python -m uvicorn main:app --reload
```

To run the live demo on your own machine, open [`docs/index.html`](docs/index.html) in a browser.

<details>
<summary>Rebuild the SQL results and CSV files</summary>

```powershell
python 09_System_Design/api/setup_demo.py
python 07_SQL_Business_Analysis/07_run_analysis.py
python 07_SQL_Business_Analysis/07_validate_dataset.py
python docs/build_data.py
```

The data generator uses a fixed seed, so the numbers always come out the same. The API works on its own copy of the database and never changes the reporting figures.

</details>

## What this project does not claim

- No real client, interviews, deployment or savings. Business sign-off is still open and marked as open in the test pack.
- The data shows where to look, not why delays happen.
- There is no real login. The API checks the role of the user ID it is given, so it is not safe to put online as it is. The live demo is separate and runs only in the visitor's browser.
- Each request has at most one order, one receipt and one invoice, all in rupees. ERP integration (FR-12) and email reminders are not built.

---

Made by Abhinav Mondal, business and data analyst in Bengaluru. [LinkedIn](https://www.linkedin.com/in/mondalabhinav) | [abhinavmondal322@gmail.com](mailto:abhinavmondal322@gmail.com) | [Returns Copilot](https://github.com/abhinav322/returns-copilot)
