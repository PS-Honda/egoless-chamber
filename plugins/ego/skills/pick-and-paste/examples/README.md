# Pick-and-paste input schema

The template renders every answer control from each item's `input` object. Add no HTML controls by hand. The full Thai page in [demo-pack.html](demo-pack.html) exercises all types, recommendations, notes, a conditional follow-up, diagrams and collapsed evidence.

Every question has `id`, `section`, `title`, `story[]`, `ask`, `use`, and `input`. Questions are required by default. Set `required:false` on the item or `input` to make the main answer optional. A per-question note is shown by default; use `note:false` to hide it or `note:{label,required,placeholder}` to configure it. Add `recommendation:{answer,label,reason,selfCritique}` for the one-click recommendation; its answer uses the normal value shape below.

| Type | Complete `input` example |
|---|---|
| Single choice | `{type:"single",options:[{value:"a",label:"ทางเลือก A",pros:"ลดเวลา",cons:"มีค่าใช้จ่าย",consequence:"เริ่มงานได้เร็ว"},{value:"b",label:"ทางเลือก B",pros:"ประหยัด",cons:"ใช้เวลานาน",consequence:"เลื่อนกำหนดส่ง"}]}` |
| Multiple choice | `{type:"multiple",min:1,max:2,options:[{value:"mail",label:"อีเมล"},{value:"chat",label:"แชต"},{value:"onsite",label:"ประชุมที่สาขา"}]}` |
| Choice + other | `{type:"choice-other",options:[{value:"onsite",label:"อบรมที่สาขา"},{value:"online",label:"อบรมออนไลน์"}],other:{label:"ระบุวิธีอื่น",required:true,placeholder:"พิมพ์คำตอบ"}}` |
| Short text | `{type:"text-short",placeholder:"ชื่อผู้รับผิดชอบ",maxLength:120}` |
| Long text | `{type:"text-long",placeholder:"อธิบายเหตุผลหรือเงื่อนไข",maxLength:2000}` |
| Yes / no / depends | `{type:"yes-no-depends",followUps:[{id:"depends-why",when:"depends",type:"text-long",label:"ขึ้นอยู่กับเงื่อนไขใด",required:true}]}` |
| Number | `{type:"number",min:1,max:50,step:1}` |
| Scale | `{type:"scale",min:1,max:5,labels:{"1":"ต่ำ","5":"สูง"}}` |
| Date | `{type:"date",min:"2027-01-01",max:"2027-12-31"}` |
| Ordering | `{type:"ordering",options:[{value:"cost",label:"ต้นทุน"},{value:"time",label:"เวลา"},{value:"risk",label:"ความเสี่ยง"}]}` |
| Matrix | `{type:"matrix",rows:[{id:"branch-a",label:"สาขา A",detail:"เปิด 20 คน"},{id:"branch-b",label:"สาขา B",detail:"เปิด 12 คน"}],options:[{value:"approve",label:"อนุมัติ"},{value:"change",label:"แก้ไข"},{value:"reject",label:"ไม่อนุมัติ"}],rowNote:true,rowHead:["รายการ","ข้อมูล"]}` |

For `multiple`, `min` and `max` count selected values. Follow-ups are shown only for the matching `when` value; their `type` is `text-short` or `text-long`. Matrix rows keep their own choice and optional note. The separate `note` field belongs to the whole question.

Recommendation answer examples: `"a"` for single choice, `["mail","chat"]` for multiple, `"2027-06-01"` for date, `{"cost":"1","time":"2"}` for ordering, and `{rows:{"branch-a":{value:"approve",note:""} }}` for matrix. For choice-other use `{value:"__other__",other:"ข้อความ"}`. To fill a required conditional follow-up, use `{value:"depends",followUps:{"depends-why":"เงื่อนไข"}}`. The scale, number and text types use a string value. Ordering uses accessible up/down buttons while retaining the rank map for drafts and JSON. Add `?selftest=1` to click and check all recommendations (this changes the local draft). For all choices include useful `pros`, `cons` and `consequence` text; explain context and why the decision matters in `story[]`.

## Comparison matrix

Add this field alongside `meta`, `sections`, and `items`. The priority list determines display order. The `question` value links to an item ID in the same pack.

```json
{
  "comparisonMatrix": {
    "title": "ผลรีวิวตามระบบ",
    "rowLabel": "เรื่อง",
    "columns": [{"id": "api", "label": "API"}, {"id": "web", "label": "Web"}],
    "priorities": [{"id": "blocker", "label": "Blocker"}, {"id": "follow-up", "label": "Follow-up"}],
    "rows": [
      {
        "label": "ผลของการ deploy ต่างเวอร์ชัน",
        "priority": "blocker",
        "priorityReason": "ผู้ใช้เวอร์ชันเดิมเปิดรายการไม่ได้",
        "cells": {
          "api": {"label": "เปลี่ยนรูปแบบข้อมูล", "detail": "Response เปลี่ยนจาก array เป็น object"},
          "web": {"label": "ต้องอ่านได้ทั้งสองรูปแบบ"}
        },
        "question": "rollout-order"
      },
      {
        "label": "ข้อความยืนยันอ่านยาก",
        "priority": "follow-up",
        "cells": {"web": {"label": "ปรับข้อความ"}}
      }
    ]
  }
}
```
