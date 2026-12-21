import React, { useState, useEffect, useMemo } from 'react';
import {
  ClipboardCheck,
  Calendar,
  CalendarOff,
  Clock,
  CheckCircle2,
  XCircle,
  AlertCircle,
  HelpCircle,
  UserCheck,
  Eye,
  Edit2,
  Trash2,
  Lock,
  Sparkles,
  Info,
  X,
  Users,
  Printer
} from 'lucide-react';
import {
  TeachingAssignment,
  Period,
  Classroom,
  Subject,
  Student,
  DayOfWeek,
  AttendanceLog,
  AttendanceStatus,
  StudentAttendanceItem,
  AcademicYear,
  AppUser,
  SchoolCalendarEntry,
  SystemSettings
} from '../../types';
import {
  DAY_ORDER,
  formatToThaiBE,
  formatThaiFullDate,
  getTodayISODate,
  getThaiWeekdayName,
  resolveCalendarDateStatus
} from '../../utils/thaiDate';

interface TeacherAttendanceViewProps {
  teacherUsername: string;
  teacherFullName: string;
  assignments: TeachingAssignment[];
  teachers: AppUser[];
  periods: Period[];
  classes: Classroom[];
  subjects: Subject[];
  students: Student[];
  attendanceLogs: AttendanceLog[];
  calendarEntries?: SchoolCalendarEntry[];
  activeYear?: AcademicYear;
  systemSettings?: SystemSettings;
  pendingAssignment?: TeachingAssignment | null;
  onClearPendingAssignment?: () => void;
  onSaveAttendance: (log: Omit<AttendanceLog, 'id'>) => Promise<void>;
  onUpdateAttendance: (id: string, log: Partial<AttendanceLog>) => Promise<void>;
  onDeleteAttendance: (id: string) => Promise<void>;
  onUpdateAssignment: (id: string, updated: Partial<TeachingAssignment>) => Promise<void>;
  openConfirm: (title: string, message: string, onConfirm: () => void, type?: 'danger' | 'warning') => void;
  showToast: (type: 'success' | 'error' | 'warning', message: string) => void;
}

export const TeacherAttendanceView: React.FC<TeacherAttendanceViewProps> = ({
  teacherUsername,
  teacherFullName,
  assignments,
  teachers,
  periods,
  classes,
  subjects,
  students,
  attendanceLogs,
  calendarEntries = [],
  activeYear,
  systemSettings,
  pendingAssignment,
  onClearPendingAssignment,
  onSaveAttendance,
  onUpdateAttendance,
  onDeleteAttendance,
  onUpdateAssignment,
  openConfirm,
  showToast
}) => {
  // Date Picker state (defaults to today's ISO date e.g. 2026-10-14)
  const [selectedDate, setSelectedDate] = useState<string>(getTodayISODate());

  // Resolve calendar status (holiday, weekend, opened-normal, transferred weekday)
  const dateCalendarStatus = useMemo(
    () => resolveCalendarDateStatus(selectedDate, calendarEntries),
    [selectedDate, calendarEntries]
  );

  // Active teaching DayOfWeek for selectedDate (null when holiday/weekend)
  const selectedDayOfWeek = dateCalendarStatus.effectiveDayOfWeek;
  const actualWeekdayName = getThaiWeekdayName(selectedDate);

  const todayISODate = getTodayISODate();
  const isFutureDate = selectedDate > todayISODate;

  // Check if the primary teacher has delegated this slot to a substitute on dateStr (blocks attendance checking)
  const isDelegatedToSubstitute = (a: TeachingAssignment, username: string, dateStr: string) => {
    if (a.teacherUsername !== username) return false;
    if (!a.substituteTeacherUsername || a.substituteTeacherUsername === username) return false;
    return !a.substituteDate || a.substituteDate === dateStr;
  };

  // Check if the primary teacher has an active/upcoming (or selected-date) substitution on this slot
  const hasActiveSubstitution = (a: TeachingAssignment, username: string, dateStr: string) => {
    if (a.teacherUsername !== username) return false;
    if (!a.substituteTeacherUsername || a.substituteTeacherUsername === username) return false;
    return !a.substituteDate || a.substituteDate >= todayISODate || a.substituteDate === dateStr;
  };

  // Helper to check if an assignment should appear in teacher's timetable on dateStr
  // Note: Primary teacher's own subjects NEVER disappear even when delegated to a substitute
  const isAssignmentActiveForTeacher = (a: TeachingAssignment, username: string, dateStr: string) => {
    if (a.teacherUsername === username) return true;
    if (a.substituteTeacherUsername === username) {
      return !a.substituteDate || a.substituteDate === dateStr;
    }
    return false;
  };

  // Teacher's timetable assignments (including own subjects and active substitutions)
  const myAssignments = assignments.filter((a) => isAssignmentActiveForTeacher(a, teacherUsername, selectedDate));

  // Sorting periods
  const sortedPeriods = useMemo(() => [...periods].sort((a, b) => a.order - b.order), [periods]);

  // Checkbox at table header: Substitution mode toggle
  const [isSubstitutionMode, setIsSubstitutionMode] = useState(false);

  // Advance Substitution Modal States
  const [selectedSubAssignment, setSelectedSubAssignment] = useState<TeachingAssignment | null>(null);
  const [isSubEnabled, setIsSubEnabled] = useState(false);
  const [subTeacherUsername, setSubTeacherUsername] = useState('');
  const [subDate, setSubDate] = useState(getTodayISODate());
  const [isSubSaving, setIsSubSaving] = useState(false);

  const openSubModal = (a: TeachingAssignment) => {
    setSelectedSubAssignment(a);
    setIsSubEnabled(!!a.substituteTeacherUsername);
    setSubTeacherUsername(a.substituteTeacherUsername || '');
    setSubDate(a.substituteDate || selectedDate || getTodayISODate());
  };

  const handleCancelSubstitution = (a: TeachingAssignment) => {
    const subName =
      teachers.find((t) => t.username === a.substituteTeacherUsername)?.fullName ||
      a.substituteTeacherUsername;
    openConfirm(
      'ยืนยันการยกเลิกการสอนแทน',
      `คุณต้องการยกเลิกการมอบหมายสอนแทนวิชา ${a.subjectCode} ${a.subjectName} (${a.className}) ให้ ${subName} ใช่หรือไม่?`,
      async () => {
        try {
          await onUpdateAssignment(a.id, {
            substituteTeacherUsername: '',
            substituteDate: ''
          });
          showToast('success', 'ยกเลิกการสอนแทนเรียบร้อยแล้ว กลับมาสอนตามปกติ');
        } catch (err) {
          showToast('error', 'เกิดข้อผิดพลาดในการยกเลิกการสอนแทน');
        }
      },
      'warning'
    );
  };

  // Filter assignments displayed in timetable
  const displayAssignments = useMemo(() => {
    if (isSubstitutionMode) {
      return assignments.filter((a) => a.teacherUsername === teacherUsername);
    }
    return assignments.filter((a) => isAssignmentActiveForTeacher(a, teacherUsername, selectedDate));
  }, [assignments, isSubstitutionMode, teacherUsername, selectedDate]);

  const teachingPeriodsOnly = useMemo(
    () => sortedPeriods.filter((p) => !p.isLunchBreak),
    [sortedPeriods]
  );

  const getPrintAssignmentSpan = (a: TeachingAssignment): number => {
    if (a.endPeriodId && a.endPeriodId !== a.periodId) {
      const sIdx = teachingPeriodsOnly.findIndex((p) => p.id === a.periodId);
      const eIdx = teachingPeriodsOnly.findIndex((p) => p.id === a.endPeriodId);
      if (sIdx !== -1 && eIdx !== -1 && eIdx >= sIdx) {
        return eIdx - sIdx + 1;
      }
    }
    if (a.periodName) {
      const match = a.periodName.match(/คาบที่\s*(\d+)\s*ถึง\s*คาบที่\s*(\d+)/);
      if (match) {
        const p1 = parseInt(match[1], 10);
        const p2 = parseInt(match[2], 10);
        if (!isNaN(p1) && !isNaN(p2) && p2 >= p1) {
          return p2 - p1 + 1;
        }
      }
    }
    return 1;
  };

  const printTotalWeeklyPeriods = useMemo(
    () => displayAssignments.reduce((sum, a) => sum + getPrintAssignmentSpan(a), 0),
    [displayAssignments, teachingPeriodsOnly]
  );

  // Calculate available substitute teachers for selectedSubAssignment (only teachers with free periods, excluding self)
  const availableSubstituteTeachers = useMemo(() => {
    if (!selectedSubAssignment) return [];
    const targetAssignment = selectedSubAssignment;

    const teachingPeriods = sortedPeriods.filter((p) => !p.isLunchBreak);
    const startIdx = teachingPeriods.findIndex((p) => p.id === targetAssignment.periodId);
    const endIdx = targetAssignment.endPeriodId
      ? teachingPeriods.findIndex((p) => p.id === targetAssignment.endPeriodId)
      : startIdx;
    const targetStart = startIdx !== -1 ? startIdx : 0;
    const targetEnd = endIdx !== -1 && endIdx >= targetStart ? endIdx : targetStart;
    const targetPeriodIds = teachingPeriods.slice(targetStart, targetEnd + 1).map((p) => p.id);

    return teachers.filter((t) => {
      // Exclude primary teacher (ไม่แสดงชื่อตนเอง)
      if (t.username === teacherUsername || t.username === targetAssignment.teacherUsername) return false;

      // Check conflict on that day/period (and same date if substitute)
      const hasConflict = assignments.some((a) => {
        if (a.id === targetAssignment.id) return false;
        if (a.dayOfWeek !== targetAssignment.dayOfWeek) return false;

        const isTeacher =
          a.teacherUsername === t.username ||
          (a.substituteTeacherUsername === t.username &&
            (!a.substituteDate || !subDate || a.substituteDate === subDate));
        if (!isTeacher) return false;

        const aStartIdx = teachingPeriods.findIndex((p) => p.id === a.periodId);
        const aEndIdx = a.endPeriodId
          ? teachingPeriods.findIndex((p) => p.id === a.endPeriodId)
          : aStartIdx;
        const realAStart = aStartIdx !== -1 ? aStartIdx : 0;
        const realAEnd = aEndIdx !== -1 && aEndIdx >= realAStart ? aEndIdx : realAStart;
        const aPeriodIds = teachingPeriods.slice(realAStart, realAEnd + 1).map((p) => p.id);

        return targetPeriodIds.some((pId) => aPeriodIds.includes(pId));
      });

      return !hasConflict;
    });
  }, [teachers, teacherUsername, selectedSubAssignment, sortedPeriods, assignments, subDate]);

  // Attendance checking modal states
  const [isCheckModalOpen, setIsCheckModalOpen] = useState(false);
  const [activeAssignment, setActiveAssignment] = useState<TeachingAssignment | null>(null);
  const [editingLogId, setEditingLogId] = useState<string | null>(null);
  const [studentRecords, setStudentRecords] = useState<StudentAttendanceItem[]>([]);
  const [isSaving, setIsSaving] = useState(false);

  // View Attendance Detail Modal
  const [viewingLog, setViewingLog] = useState<AttendanceLog | null>(null);

  // Teacher logs (including substitutions)
  const teacherLogs = attendanceLogs.filter(
    (l) => l.teacherUsername === teacherUsername || l.substituteTeacherUsername === teacherUsername
  );

  // Auto-open modal when navigating from Dashboard with pendingAssignment
  useEffect(() => {
    if (pendingAssignment) {
      const today = getTodayISODate();
      const todayCalStatus = resolveCalendarDateStatus(today, calendarEntries);
      if (todayCalStatus.isHoliday) {
        showToast(
          'warning',
          `วันนี้ (${formatToThaiBE(today)}) เป็น${todayCalStatus.holidayTitle} ไม่สามารถเช็คชื่อนักเรียนได้`
        );
        onClearPendingAssignment?.();
        return;
      }

      if (isDelegatedToSubstitute(pendingAssignment, teacherUsername, today)) {
        const subName =
          teachers.find((t) => t.username === pendingAssignment.substituteTeacherUsername)?.fullName ||
          pendingAssignment.substituteTeacherUsername;
        showToast(
          'warning',
          `วิชานี้มอบหมายให้ ${subName} สอนแทน${
            pendingAssignment.substituteDate ? `ในวันที่ ${formatToThaiBE(pendingAssignment.substituteDate)}` : ''
          }แล้ว ไม่สามารถเช็คชื่อได้`
        );
        onClearPendingAssignment?.();
        return;
      }

      setSelectedDate(today);
      setActiveAssignment(pendingAssignment);

      const existingLog = teacherLogs.find(
        (l) =>
          l.date === today &&
          l.subjectId === pendingAssignment.subjectId &&
          l.classId === pendingAssignment.classId &&
          l.periodId === pendingAssignment.periodId
      );

      if (existingLog) {
        setEditingLogId(existingLog.id);
        setStudentRecords(existingLog.records);
      } else {
        setEditingLogId(null);
        const classStudents = students
          .filter((s) => s.classId === pendingAssignment.classId || s.className === pendingAssignment.className)
          .sort((a, b) => a.seq - b.seq);

        const initialRecords: StudentAttendanceItem[] = classStudents.map((s, idx) => ({
          studentId: s.id,
          seq: s.seq || idx + 1,
          studentName: s.name,
          status: 'present' as AttendanceStatus,
        }));

        setStudentRecords(initialRecords);
      }

      setIsCheckModalOpen(true);
      onClearPendingAssignment?.();
    }
  }, [pendingAssignment]);

  // Open attendance modal for a timetable slot
  const handleSlotClick = (assignment: TeachingAssignment, slotDay: DayOfWeek) => {
    // ENFORCE: Block checking attendance on future dates
    if (selectedDate > getTodayISODate()) {
      showToast(
        'warning',
        `ไม่สามารถเช็คชื่อนักเรียนล่วงหน้าได้ (เลือกได้ไม่เกินวันที่ปัจจุบัน ${formatToThaiBE(getTodayISODate())})`
      );
      return;
    }

    // ENFORCE: Block checking attendance on holidays or weekends (unless opened as normal)
    if (dateCalendarStatus.isHoliday) {
      showToast(
        'warning',
        `วันที่ ${formatToThaiBE(selectedDate)} เป็น${dateCalendarStatus.holidayTitle} ไม่สามารถเช็คชื่อนักเรียนได้`
      );
      return;
    }

    // ENFORCE: Block checking attendance if this class was delegated to a substitute teacher for selectedDate
    if (isDelegatedToSubstitute(assignment, teacherUsername, selectedDate)) {
      const subName =
        teachers.find((t) => t.username === assignment.substituteTeacherUsername)?.fullName ||
        assignment.substituteTeacherUsername;
      showToast(
        'warning',
        `วิชานี้มอบหมายให้ ${subName} สอนแทน${
          assignment.substituteDate ? `ในวันที่ ${formatToThaiBE(assignment.substituteDate)}` : ''
        }แล้ว ไม่สามารถเช็คชื่อได้`
      );
      return;
    }

    // ENFORCE: "แล้วให้ระบบเลือกวันเช็คชื่อที่ตรงกับวันที่เลือกได้เท่านั้น ถ้าเป็นวันอื่นไม่สามารถเช็คชื่อได้"
    if (slotDay !== selectedDayOfWeek) {
      showToast(
        'warning',
        selectedDayOfWeek
          ? `วันที่ท่านเลือก (${formatToThaiBE(selectedDate)}) จัดสอนตามตารางวัน${selectedDayOfWeek} ไม่สามารถเช็คชื่อตารางสอนของวัน${slotDay}ได้`
          : `วันที่ท่านเลือก (${formatToThaiBE(selectedDate)}) ยังไม่มีตารางสอนที่เปิดใช้งาน`
      );
      return;
    }

    setActiveAssignment(assignment);

    // Check if an existing log exists for this date, subject, and class
    const existingLog = teacherLogs.find(
      (l) =>
        l.date === selectedDate &&
        l.subjectId === assignment.subjectId &&
        l.classId === assignment.classId &&
        l.periodId === assignment.periodId
    );

    if (existingLog) {
      setEditingLogId(existingLog.id);
      setStudentRecords(existingLog.records);
    } else {
      setEditingLogId(null);
      // Fetch students for this class
      const classStudents = students
        .filter((s) => s.classId === assignment.classId || s.className === assignment.className)
        .sort((a, b) => a.seq - b.seq);

      const initialRecords: StudentAttendanceItem[] = classStudents.map((s, idx) => ({
        studentId: s.id,
        seq: s.seq || idx + 1,
        studentName: s.name,
        status: 'present' as AttendanceStatus,
      }));

      setStudentRecords(initialRecords);
    }

    setIsCheckModalOpen(true);
  };

  // Change individual student status
  const handleStatusChange = (index: number, newStatus: AttendanceStatus) => {
    setStudentRecords((prev) => {
      const updated = [...prev];
      updated[index] = { ...updated[index], status: newStatus };
      return updated;
    });
  };

  // Function to mark all present: "มีฟังก์ชั่นเช็คมาเรียนทั้งหมด"
  const handleMarkAllPresent = () => {
    setStudentRecords((prev) =>
      prev.map((item) => ({ ...item, status: 'present' }))
    );
    showToast('success', 'เช็คมาเรียนให้กับนักเรียนทุกคนเรียบร้อย');
  };

  // Calculate live summary numbers
  const liveSummary = studentRecords.reduce(
    (acc, curr) => {
      acc[curr.status] = (acc[curr.status] || 0) + 1;
      acc.total += 1;
      return acc;
    },
    { present: 0, absent: 0, late: 0, sick: 0, leave: 0, total: 0 }
  );

  // Save attendance
  const handleSaveAttendance = async () => {
    if (!activeAssignment) return;

    const targetDate = editingLogId
      ? teacherLogs.find((l) => l.id === editingLogId)?.date || selectedDate
      : selectedDate;
    if (targetDate > getTodayISODate()) {
      showToast(
        'warning',
        `ไม่สามารถเช็คชื่อนักเรียนล่วงหน้าได้ (วันที่ ${formatToThaiBE(targetDate)})`
      );
      setIsCheckModalOpen(false);
      return;
    }
    const targetCalStatus = resolveCalendarDateStatus(targetDate, calendarEntries);
    if (targetCalStatus.isHoliday) {
      showToast(
        'warning',
        `วันที่ ${formatToThaiBE(targetDate)} เป็น${targetCalStatus.holidayTitle} ไม่สามารถเช็คชื่อนักเรียนได้`
      );
      setIsCheckModalOpen(false);
      return;
    }

    setIsSaving(true);
    try {
      const summaryPayload = {
        present: liveSummary.present,
        absent: liveSummary.absent,
        late: liveSummary.late,
        sick: liveSummary.sick,
        leave: liveSummary.leave,
        total: liveSummary.total,
      };

      if (editingLogId) {
        await onUpdateAttendance(editingLogId, {
          records: studentRecords,
          summary: summaryPayload,
          updatedAt: new Date().toISOString()
        });
        showToast('success', 'อัพเดทข้อมูลการเช็คชื่อเรียบร้อยแล้ว');
      } else {
        await onSaveAttendance({
          academicYearId: activeYear?.id || 'year_2569',
          subjectId: activeAssignment.subjectId,
          subjectCode: activeAssignment.subjectCode,
          subjectName: activeAssignment.subjectName,
          classId: activeAssignment.classId,
          className: activeAssignment.className,
          date: selectedDate,
          thaiDateStr: formatToThaiBE(selectedDate),
          dayOfWeek: selectedDayOfWeek || activeAssignment.dayOfWeek,
          periodId: activeAssignment.periodId,
          periodName: activeAssignment.periodName,
          teacherUsername,
          teacherName: teacherFullName,
          substituteTeacherUsername: activeAssignment.substituteTeacherUsername,
          records: studentRecords,
          summary: summaryPayload,
          updatedAt: new Date().toISOString(),
        });
        showToast('success', 'บันทึกการเช็คชื่อนักเรียนสำเร็จแล้ว');
      }
      setIsCheckModalOpen(false);
    } catch (err) {
      showToast('error', 'เกิดข้อผิดพลาดในการบันทึกข้อมูล');
    } finally {
      setIsSaving(false);
    }
  };

  // Delete attendance log
  const handleDeleteLog = (log: AttendanceLog) => {
    openConfirm(
      'ยืนยันการลบประวัติการเช็คชื่อ',
      `คุณต้องการลบข้อมูลเช็คชื่อวิชา ${log.subjectName} ประจำวันที่ ${log.thaiDateStr} ใช่หรือไม่?`,
      () => onDeleteAttendance(log.id),
      'danger'
    );
  };

  // Open edit modal directly from logs table
  const handleEditFromLog = (log: AttendanceLog) => {
    if (log.date > getTodayISODate()) {
      showToast(
        'warning',
        `ไม่สามารถเช็คชื่อหรือแก้ไขข้อมูลวันที่ล่วงหน้า (${formatToThaiBE(log.date)}) ได้`
      );
      return;
    }
    const logCalStatus = resolveCalendarDateStatus(log.date, calendarEntries);
    if (logCalStatus.isHoliday) {
      showToast(
        'warning',
        `วันที่ ${formatToThaiBE(log.date)} เป็น${logCalStatus.holidayTitle} ไม่สามารถเช็คชื่อหรือแก้ไขข้อมูลในวันหยุดได้`
      );
      return;
    }

    const matchedAssignment = myAssignments.find(
      (a) => a.subjectId === log.subjectId && a.classId === log.classId && a.periodId === log.periodId
    ) || {
      id: 'temp',
      teacherUsername: log.teacherUsername,
      teacherName: log.teacherName || teacherFullName,
      substituteTeacherUsername: log.substituteTeacherUsername,
      classId: log.classId,
      className: log.className,
      subjectId: log.subjectId,
      subjectCode: log.subjectCode,
      subjectName: log.subjectName,
      periodId: log.periodId,
      periodName: log.periodName,
      dayOfWeek: log.dayOfWeek,
      color: '#0C7C82'
    };

    setActiveAssignment(matchedAssignment);
    setEditingLogId(log.id);
    setStudentRecords(log.records);
    setIsCheckModalOpen(true);
  };

  return (
    <div className="space-y-6">
      <style dangerouslySetInnerHTML={{ __html: `
        @page {
          size: A4 landscape !important;
          margin: 0.5cm !important;
        }
        @media print {
          @page {
            size: A4 landscape !important;
            margin: 0.5cm !important;
          }
        }
      ` }} />

      {/* Date Picker Header Card */}
      <div className="bg-white rounded-3xl p-6 border border-slate-100 shadow-xs flex flex-col md:flex-row items-start md:items-center justify-between gap-4 no-print">
        <div>
          <span className="text-xs font-bold text-teal-700 bg-teal-50 px-2.5 py-1 rounded-full uppercase tracking-wider inline-block mb-1">
            เลือกวันที่เช็คชื่อ (พ.ศ. ภาษาไทย)
          </span>
          <h2 className="text-xl font-bold text-slate-800 flex items-center gap-2">
            <ClipboardCheck className="w-6 h-6 text-[#0C7C82]" />
            <span>ตารางสอนและการเช็คชื่อนักเรียน</span>
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            {formatThaiFullDate(selectedDate)} (ตรงกับวัน{actualWeekdayName || '-'}
            {dateCalendarStatus.isHoliday
              ? ` • ${dateCalendarStatus.holidayTitle}`
              : dateCalendarStatus.isOpenedNormal && selectedDayOfWeek
              ? ` • เปิดสอนตารางวัน${selectedDayOfWeek}`
              : ''}
            )
          </p>
        </div>

        {/* Date Picker Control in Buddhist Era Thai format */}
        <div className="flex items-center gap-3 bg-slate-50 p-2 rounded-2xl border border-slate-200">
          <Calendar className="w-5 h-5 text-[#0C7C82] ml-2 shrink-0" />
          <div className="flex flex-col">
            <span className="text-[10px] text-slate-400 font-semibold uppercase">
              วันที่ในระบบ (พ.ศ.)
            </span>
            <span className="text-xs font-bold text-slate-800">
              {formatToThaiBE(selectedDate)}
            </span>
          </div>
          <input
            type="date"
            value={selectedDate}
            max={isSubstitutionMode ? undefined : todayISODate}
            onChange={(e) => {
              const nextDate = e.target.value;
              if (!nextDate) return;
              if (!isSubstitutionMode && nextDate > todayISODate) {
                showToast(
                  'warning',
                  `ไม่สามารถเลือกวันที่ล่วงหน้าเพื่อเช็คชื่อได้ (เลือกได้ไม่เกินวันที่ ${formatToThaiBE(todayISODate)})`
                );
                setSelectedDate(todayISODate);
                return;
              }
              setSelectedDate(nextDate);
            }}
            className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 bg-white cursor-pointer focus:ring-2 focus:ring-[#0C7C82]"
          />
        </div>
      </div>

      {/* Timetable Notice */}
      {isSubstitutionMode ? (
        <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-300 text-amber-950 text-xs flex items-center gap-2.5 shadow-2xs no-print">
          <Users className="w-4 h-4 text-amber-700 shrink-0" />
          <span>
            <strong>โหมดจัดสอนแทนล่วงหน้าเปิดอยู่:</strong> คลิกที่คาบสอนในตารางด้านล่างเพื่อเลือกครูผู้สอนแทนและกำหนดวันที่ต้องการให้สอนแทน หรือคลิกเพื่อแก้ไข/ยกเลิก
          </span>
        </div>
      ) : isFutureDate ? (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-300 text-amber-950 text-xs flex items-center gap-3 shadow-2xs no-print">
          <Lock className="w-5 h-5 text-amber-600 shrink-0" />
          <div>
            <div className="font-bold text-sm text-amber-900">
              ไม่สามารถเช็คชื่อนักเรียนล่วงหน้าได้
            </div>
            <div className="text-amber-800 mt-0.5">
              วันที่ <strong>{formatToThaiBE(selectedDate)}</strong> เป็นวันที่ล่วงหน้า ระบบอนุญาตให้เช็คชื่อได้ไม่เกินวันที่ปัจจุบัน (<strong>{formatToThaiBE(todayISODate)}</strong>)
            </div>
          </div>
        </div>
      ) : dateCalendarStatus.isHoliday ? (
        <div className="p-4 rounded-2xl bg-red-50 border border-red-300 text-red-900 text-xs flex items-center gap-3 shadow-2xs no-print">
          <AlertCircle className="w-5 h-5 text-red-600 shrink-0" />
          <div>
            <div className="font-bold text-sm text-red-800">
              วันหยุด: {dateCalendarStatus.holidayTitle}
            </div>
            <div className="text-red-700 mt-0.5">
              วันที่ <strong>{formatToThaiBE(selectedDate)}</strong> เป็นวันหยุดตามปฏิทินการศึกษา ระบบปิดการเช็คชื่อนักเรียนสำหรับวันนี้ (หากต้องการจัดสอนแทนล่วงหน้ายังสามารถเปิดโหมดจัดสอนแทนได้)
            </div>
          </div>
        </div>
      ) : dateCalendarStatus.isOpenedNormal ? (
        <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-300 text-emerald-950 text-xs flex items-center gap-2.5 shadow-2xs no-print">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>
            <strong>วันเปิดเรียนปกติ ({dateCalendarStatus.entry?.title || 'เปิดสอนชดเชย'}):</strong>{' '}
            วันที่ <strong>{formatToThaiBE(selectedDate)}</strong>{' '}
            {selectedDayOfWeek ? (
              <>
                ระบบเปิดให้เช็คชื่อตามตารางสอนของ <strong>วัน{selectedDayOfWeek}</strong>
                {dateCalendarStatus.entry?.transferredFromDate
                  ? ` (โอนมาจากวันที่ ${formatToThaiBE(dateCalendarStatus.entry.transferredFromDate)})`
                  : ''}
              </>
            ) : (
              'ยังไม่ได้กำหนดตารางสอนที่โอนมาสำหรับวันนี้'
            )}
          </span>
        </div>
      ) : (
        <div className="p-3.5 rounded-2xl bg-teal-50/70 border border-teal-200 text-teal-900 text-xs flex items-center gap-2.5 no-print">
          <Info className="w-4 h-4 text-teal-700 shrink-0" />
          <span>
            <strong>เงื่อนไขความถูกต้อง:</strong> วันที่ที่เลือกคือ <strong>{formatToThaiBE(selectedDate)} (วัน{selectedDayOfWeek || '-'})</strong> ระบบจะอนุญาตให้คลิกเช็คชื่อได้เฉพาะคาบสอนของ <strong>วัน{selectedDayOfWeek || '-'}</strong> เท่านั้น คาบของวันอื่นจะถูกล็อคไว้
          </span>
        </div>
      )}

      {/* Monday - Friday Timetable (ตารางสอน วันจันทร์-วันศุกร์) */}
      <div className="bg-white rounded-3xl border border-slate-100 shadow-xs overflow-hidden print:border-none print:shadow-none print:rounded-none print:overflow-visible print:bg-white print:p-0 print:m-0">
        <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
          <div className="flex items-center gap-2">
            <Clock className="w-5 h-5 text-[#0C7C82]" />
            <h3 className="font-bold text-slate-800 text-base">
              ตารางสอนประจำสัปดาห์ (วันจันทร์ - วันศุกร์)
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 transition-colors shadow-2xs cursor-pointer"
              title="พิมพ์ตารางสอนประจำสัปดาห์ (แนวนอน ขาว-ดำ)"
            >
              <Printer className="w-4 h-4 text-slate-600" />
              <span>พิมพ์ตารางสอน</span>
            </button>

            {/* Table Header Checkbox for Advance Substitution */}
            <label className="flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-teal-50 border border-teal-200 cursor-pointer hover:bg-teal-100 transition-colors shadow-2xs">
              <input
                type="checkbox"
                checked={isSubstitutionMode}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setIsSubstitutionMode(checked);
                  if (!checked && selectedDate > todayISODate) {
                    setSelectedDate(todayISODate);
                  }
                }}
                className="w-4 h-4 rounded text-[#0C7C82] focus:ring-[#0C7C82] border-slate-300 cursor-pointer"
              />
              <span className="text-xs font-bold text-[#0C7C82] flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5" />
                <span>เปิดโหมดจัดสอนแทนล่วงหน้า</span>
              </span>
            </label>

            <span className="text-xs text-slate-400 hidden sm:inline">
              {isSubstitutionMode ? 'คลิกที่คาบสอนเพื่อระบุครูสอนแทน' : 'คลิกที่คาบสอนเพื่อทำการเช็คชื่อ'}
            </span>
          </div>
        </div>

        {/* Print-Only Plain Black & White Single-Page Landscape Timetable */}
        <div className="hidden print:block print-bw-single-page w-full">
          <div className="text-center pb-2 mb-2 border-b border-black">
            <h1 className="text-[14px] font-bold leading-tight">
              {systemSettings?.schoolName || 'สถานศึกษา'}
            </h1>
            <h2 className="text-[12px] font-bold leading-tight mt-0.5">
              ตารางสอนประจำสัปดาห์
            </h2>
            <p className="text-[10.5px] leading-tight mt-0.5">
              ครูผู้สอน: <strong>{teacherFullName}</strong> | ปีการศึกษา:{' '}
              <strong>{activeYear?.name || '2569'}</strong> | รวม{' '}
              <strong>{printTotalWeeklyPeriods}</strong> คาบ/สัปดาห์
            </p>
          </div>

          <table
            className={`w-full table-fixed border-collapse text-center ${
              sortedPeriods.length > 9 ? 'text-[9px]' : 'text-[10px]'
            }`}
          >
            <thead>
              <tr>
                <th className="w-[74px] py-1.5 px-1 border border-black font-bold align-middle">
                  วัน / คาบ
                </th>
                {sortedPeriods.map((p) => (
                  <th
                    key={p.id}
                    className="py-1.5 px-1 border border-black font-bold align-middle leading-tight"
                  >
                    <div>{p.isLunchBreak ? 'พักกลางวัน' : p.name}</div>
                    <div className="text-[8.5px] font-normal mt-0.5">
                      {p.startTime} - {p.endTime}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {DAY_ORDER.map((day) => {
                const dayAssignments = displayAssignments.filter((a) => a.dayOfWeek === day);
                const dayTotalPeriods = dayAssignments.reduce(
                  (sum, a) => sum + getPrintAssignmentSpan(a),
                  0
                );
                const printCells: React.ReactNode[] = [];
                let skipCount = 0;

                for (let i = 0; i < sortedPeriods.length; i++) {
                  if (skipCount > 0) {
                    skipCount--;
                    continue;
                  }

                  const period = sortedPeriods[i];

                  if (period.isLunchBreak) {
                    printCells.push(
                      <td
                        key={period.id}
                        className="py-2 px-1 border border-black text-center align-middle"
                      >
                        พักกลางวัน
                      </td>
                    );
                    continue;
                  }

                  const assignment =
                    dayAssignments.find(
                      (a) => a.teacherUsername === teacherUsername && a.periodId === period.id
                    ) || dayAssignments.find((a) => a.periodId === period.id);

                  if (assignment) {
                    let span = 1;
                    if (assignment.endPeriodId && assignment.endPeriodId !== assignment.periodId) {
                      const sIdx = sortedPeriods.findIndex((p) => p.id === assignment.periodId);
                      const eIdx = sortedPeriods.findIndex((p) => p.id === assignment.endPeriodId);
                      if (sIdx !== -1 && eIdx >= sIdx) {
                        span = eIdx - sIdx + 1;
                      }
                    } else {
                      const computedSpan = getPrintAssignmentSpan(assignment);
                      if (computedSpan > 1) {
                        span = Math.min(computedSpan, sortedPeriods.length - i);
                      }
                    }
                    skipCount = span - 1;

                    const startP =
                      sortedPeriods.find((p) => p.id === assignment.periodId) || period;
                    const endP = assignment.endPeriodId
                      ? sortedPeriods.find((p) => p.id === assignment.endPeriodId) || startP
                      : sortedPeriods[Math.min(sortedPeriods.length - 1, i + span - 1)] || startP;

                    const isOwner = assignment.teacherUsername === teacherUsername;
                    const isSubForMe = assignment.substituteTeacherUsername === teacherUsername;
                    const showSubInfo =
                      isOwner &&
                      (isSubstitutionMode
                        ? !!assignment.substituteTeacherUsername
                        : hasActiveSubstitution(assignment, teacherUsername, selectedDate));
                    const subTeacherName = assignment.substituteTeacherUsername
                      ? teachers.find((t) => t.username === assignment.substituteTeacherUsername)
                          ?.fullName || assignment.substituteTeacherUsername
                      : '';

                    printCells.push(
                      <td
                        key={period.id}
                        colSpan={span}
                        className="py-2 px-1 border border-black text-center align-middle leading-tight break-words"
                      >
                        <div className="font-bold">{assignment.className}</div>
                        <div className="font-bold mt-0.5">{assignment.subjectCode}</div>
                        <div className="mt-0.5">{assignment.subjectName}</div>
                        {!isOwner && isSubForMe ? (
                          <div className="text-[8.5px] mt-0.5">
                            (รับสอนแทน: {assignment.teacherName})
                          </div>
                        ) : showSubInfo ? (
                          <div className="text-[8.5px] mt-0.5">
                            (สอนแทน: {subTeacherName})
                          </div>
                        ) : null}
                        <div className="text-[8.5px] mt-0.5">
                          {startP.startTime} - {endP.endTime}
                        </div>
                      </td>
                    );
                  } else {
                    printCells.push(
                      <td
                        key={period.id}
                        className="py-2 px-1 border border-black text-center align-middle"
                      >
                        -
                      </td>
                    );
                  }
                }

                return (
                  <tr key={day}>
                    <td className="py-2 px-1 border border-black text-center align-middle font-bold leading-tight">
                      <div>วัน{day}</div>
                      <div className="text-[8.5px] font-normal mt-0.5">
                        {dayTotalPeriods} คาบ
                      </div>
                    </td>
                    {printCells}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="overflow-x-auto no-print">
          <table className="w-full text-center border-collapse">
            <thead>
              <tr className="bg-slate-50/80 text-[11px] font-bold text-slate-600 border-b border-slate-200">
                <th className="py-4 px-4 w-32 border-r border-slate-200 bg-slate-100/70 text-slate-700 font-extrabold">
                  วัน / คาบ
                </th>
                {sortedPeriods.map((p) => (
                  <th
                    key={p.id}
                    className={`py-3 px-3 border-r border-slate-200 min-w-[130px] ${
                      p.isLunchBreak ? 'bg-amber-50/60 text-amber-900' : ''
                    }`}
                  >
                    <div className="font-bold">{p.isLunchBreak ? 'พักกลางวัน' : p.name}</div>
                    <div className="text-[10px] font-mono font-normal text-slate-500">
                      {p.startTime} - {p.endTime}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {DAY_ORDER.map((day) => {
                const isSelectedDay = day === selectedDayOfWeek;
                const isHolidayRow = dateCalendarStatus.isHoliday && day === actualWeekdayName;

                return (
                  <tr
                    key={day}
                    className={`transition-colors ${
                      isSelectedDay
                        ? 'bg-teal-50/30'
                        : isHolidayRow
                        ? 'bg-rose-50/30'
                        : 'hover:bg-slate-50/50'
                    }`}
                  >
                    {/* Left: Monday - Friday */}
                    <td
                      className={`py-5 px-4 font-bold border-r border-slate-200 text-center ${
                        isSelectedDay
                          ? 'bg-[#0C7C82] text-white shadow-xs'
                          : isHolidayRow
                          ? 'bg-rose-600 text-white shadow-xs'
                          : 'bg-slate-50/70 text-slate-700'
                      }`}
                    >
                      <div className="text-sm">วัน{day}</div>
                      {isSelectedDay ? (
                        <span className="inline-block px-2 py-0.5 mt-1 rounded-full text-[10px] bg-white text-[#0C7C82] font-extrabold shadow-2xs">
                          {dateCalendarStatus.isOpenedNormal ? 'เปิดสอนวันนี้' : 'วันปัจจุบัน'}
                        </span>
                      ) : isHolidayRow ? (
                        <div className="mt-1 space-y-0.5">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] bg-white text-rose-700 font-extrabold shadow-2xs">
                            <CalendarOff className="w-3 h-3" />
                            <span>วันหยุด</span>
                          </span>
                          <div
                            className="text-[10px] text-rose-100 font-medium line-clamp-1"
                            title={dateCalendarStatus.holidayTitle}
                          >
                            {dateCalendarStatus.holidayTitle}
                          </div>
                        </div>
                      ) : (
                        <span className="text-[10px] text-slate-400 font-normal block mt-0.5">
                          ล็อค
                        </span>
                      )}
                    </td>

                    {/* Columns: Periods */}
                    {sortedPeriods.map((period) => {
                      if (period.isLunchBreak) {
                        return (
                          <td
                            key={period.id}
                            className="p-2 border-r border-slate-200 bg-amber-50/30 text-amber-800 text-[11px] font-medium"
                          >
                            <span className="inline-block py-2 px-1 text-slate-400">
                              พักกลางวัน
                            </span>
                          </td>
                        );
                      }

                      // Find assignment for this day and period (prefer owner assignment if both exist)
                      const matchesSlot = (a: TeachingAssignment) => {
                        if (a.dayOfWeek !== day) return false;
                        if (a.periodId === period.id) return true;
                        if (a.endPeriodId && a.endPeriodId !== a.periodId) {
                          const startIdx = periods.findIndex((p) => p.id === a.periodId);
                          const endIdx = periods.findIndex((p) => p.id === a.endPeriodId);
                          const currIdx = periods.findIndex((p) => p.id === period.id);
                          if (startIdx !== -1 && endIdx !== -1 && currIdx >= startIdx && currIdx <= endIdx) {
                            return true;
                          }
                        }
                        return false;
                      };
                      const assignment =
                        displayAssignments.find((a) => a.teacherUsername === teacherUsername && matchesSlot(a)) ||
                        displayAssignments.find(matchesSlot);

                      if (!assignment) {
                        return (
                          <td
                            key={period.id}
                            className="p-2 border-r border-slate-200 text-slate-300 text-center"
                          >
                            -
                          </td>
                        );
                      }

                      const isOwner = assignment.teacherUsername === teacherUsername;
                      const isSubForMe = assignment.substituteTeacherUsername === teacherUsername;
                      const isDelegated = isDelegatedToSubstitute(assignment, teacherUsername, selectedDate);
                      const showSubInfo =
                        isOwner &&
                        (isSubstitutionMode
                          ? !!assignment.substituteTeacherUsername
                          : hasActiveSubstitution(assignment, teacherUsername, selectedDate));
                      const isRedSubCard = showSubInfo || isDelegated || (!isOwner && isSubForMe);
                      const subTeacherName = assignment.substituteTeacherUsername
                        ? teachers.find((t) => t.username === assignment.substituteTeacherUsername)?.fullName ||
                          assignment.substituteTeacherUsername
                        : '';

                      // Check if already checked on selectedDate
                      const isAlreadyChecked = teacherLogs.some(
                        (l) =>
                          l.date === selectedDate &&
                          l.subjectId === assignment.subjectId &&
                          l.classId === assignment.classId &&
                          (l.periodId === assignment.periodId || l.periodId === period.id)
                      );

                      const handleCardActivate = () => {
                        if (isSubstitutionMode) {
                          openSubModal(assignment);
                        } else {
                          handleSlotClick(assignment, day);
                        }
                      };

                      return (
                        <td key={period.id} className="p-2 border-r border-slate-200">
                          <div
                            role="button"
                            tabIndex={0}
                            onClick={handleCardActivate}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                handleCardActivate();
                              }
                            }}
                            className={`w-full p-2.5 rounded-xl border text-left transition-all flex flex-col justify-between group ${
                              isRedSubCard
                                ? isDelegated && !isSubstitutionMode
                                  ? 'cursor-not-allowed bg-red-50 border-red-400 ring-1 ring-red-300'
                                  : 'cursor-pointer hover:scale-102 hover:shadow-md bg-red-50 border-red-400 ring-1 ring-red-300'
                                : isSubstitutionMode
                                ? 'cursor-pointer hover:scale-102 hover:shadow-md border-amber-300 bg-amber-50/40 ring-1 ring-amber-200'
                                : isHolidayRow
                                ? 'cursor-not-allowed opacity-75 bg-rose-50/60 border-rose-200'
                                : isFutureDate && isSelectedDay
                                ? 'cursor-not-allowed opacity-75 bg-amber-50/50 border-amber-200'
                                : isSelectedDay
                                ? 'cursor-pointer hover:scale-102 hover:shadow-md border-teal-300 bg-white ring-1 ring-teal-200'
                                : 'cursor-pointer opacity-70 bg-slate-50 border-slate-200 hover:opacity-90'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-1 mb-1">
                              <span
                                className="px-2 py-0.5 rounded-md text-[10px] text-white font-bold shadow-2xs"
                                style={{ backgroundColor: isRedSubCard ? '#DC2626' : (assignment.color || '#0C7C82') }}
                              >
                                {assignment.className}
                              </span>

                              {isSubstitutionMode ? (
                                <span
                                  className={`inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded-full border ${
                                    assignment.substituteTeacherUsername
                                      ? 'text-red-700 bg-red-100 border-red-300'
                                      : 'text-amber-800 bg-amber-100 border-amber-200'
                                  }`}
                                >
                                  <Edit2 className="w-3 h-3" />
                                  <span>{assignment.substituteTeacherUsername ? 'แก้ไขสอนแทน' : 'สอนแทน'}</span>
                                </span>
                              ) : isDelegated ? (
                                <span className="inline-flex items-center gap-0.5 text-[10px] text-red-700 font-bold bg-red-100 px-1.5 py-0.5 rounded-full border border-red-300">
                                  <Lock className="w-3 h-3" />
                                  <span>มอบสอนแทนแล้ว</span>
                                </span>
                              ) : isHolidayRow ? (
                                <span className="inline-flex items-center gap-0.5 text-[10px] text-rose-700 font-bold bg-rose-100 px-1.5 py-0.5 rounded-full border border-rose-300">
                                  <CalendarOff className="w-3 h-3" />
                                  <span>วันหยุด</span>
                                </span>
                              ) : isFutureDate && isSelectedDay ? (
                                <span className="inline-flex items-center gap-0.5 text-[10px] text-amber-800 font-bold bg-amber-100 px-1.5 py-0.5 rounded-full border border-amber-200">
                                  <Lock className="w-3 h-3" />
                                  <span>ยังไม่ถึงวัน</span>
                                </span>
                              ) : isSelectedDay ? (
                                isAlreadyChecked ? (
                                  <span className="inline-flex items-center gap-0.5 text-[10px] text-emerald-600 font-bold bg-emerald-50 px-1.5 py-0.5 rounded-full">
                                    <CheckCircle2 className="w-3 h-3" />
                                    <span>เช็คแล้ว</span>
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-0.5 text-[10px] text-teal-600 font-bold bg-teal-50 px-1.5 py-0.5 rounded-full animate-pulse">
                                    <span>พร้อมเช็ค</span>
                                  </span>
                                )
                              ) : (
                                <Lock className="w-3 h-3 text-slate-400" />
                              )}
                            </div>

                            <div>
                              <div className={`font-extrabold text-[11px] truncate ${isRedSubCard ? 'text-red-700' : 'text-[#0C7C82]'}`}>
                                {assignment.subjectCode}
                              </div>
                              <div className={`text-[10px] font-semibold truncate ${isRedSubCard ? 'text-red-950' : 'text-slate-800'}`}>
                                {assignment.subjectName}
                              </div>

                              {showSubInfo && (
                                <div className="mt-1.5 space-y-1">
                                  <div className="text-[10px] font-bold text-red-800 bg-red-100 px-1.5 py-0.5 rounded border border-red-300">
                                    <div>สอนแทนโดย: {subTeacherName}</div>
                                    {assignment.substituteDate && (
                                      <div className="text-[9px] font-semibold text-red-700">
                                        วันที่ {formatToThaiBE(assignment.substituteDate)}
                                      </div>
                                    )}
                                  </div>
                                  <div
                                    className="flex items-center gap-1"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <button
                                      type="button"
                                      onClick={() => openSubModal(assignment)}
                                      className="flex-1 inline-flex items-center justify-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-white text-red-700 border border-red-300 hover:bg-red-100 transition-colors cursor-pointer"
                                      title="แก้ไขการจัดสอนแทน"
                                    >
                                      <Edit2 className="w-2.5 h-2.5" />
                                      <span>แก้ไข</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleCancelSubstitution(assignment)}
                                      className="flex-1 inline-flex items-center justify-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-red-600 text-white border border-red-600 hover:bg-red-700 transition-colors cursor-pointer"
                                      title="ยกเลิกการสอนแทน"
                                    >
                                      <X className="w-2.5 h-2.5" />
                                      <span>ยกเลิก</span>
                                    </button>
                                  </div>
                                </div>
                              )}

                              {!isOwner && isSubForMe && (
                                <div className="mt-1 text-[10px] font-bold text-red-800 bg-red-100 px-1.5 py-0.5 rounded border border-red-300 inline-block">
                                  รับสอนแทน: {assignment.teacherName}
                                </div>
                              )}
                            </div>

                            <div className={`text-[10px] font-mono font-medium mt-2 pt-1 border-t ${isRedSubCard ? 'text-red-700 border-red-200' : 'text-slate-500 border-slate-100'}`}>
                              {period.startTime} - {period.endTime}
                            </div>
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Saved Attendance Logs Section as required:
          "แสดงตารางเป็นรายการตามที่บันทึก เป็นรายวิชา ,
          ประกอบด้วย นักเรียน ,วันที่, มาเรียน,ขาด,สาย,ป่วย,กิจ (แสดงเป็นตัวเลขสรุปประจำวัน),(ดู,แก้ไข,ลบ)" */}
      <div className="bg-white rounded-3xl border border-slate-100 shadow-xs overflow-hidden no-print">
        <div className="p-6 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h3 className="font-bold text-slate-800 text-base">
              ประวัติการบันทึกการเช็คชื่อของครู
            </h3>
            <p className="text-xs text-slate-500">
              สรุปยอด มาเรียน, ขาด, สาย, ป่วย, กิจ ประจำวันในแต่ละรายวิชา
            </p>
          </div>
          <span className="text-xs px-3 py-1 rounded-full bg-teal-50 text-[#0C7C82] font-bold">
            ทั้งหมด {teacherLogs.length} รายการ
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50/80 text-[11px] font-bold text-slate-500 uppercase tracking-wider border-b border-slate-100">
                <th className="py-4 px-6">วันที่</th>
                <th className="py-4 px-6">รายวิชา & ชั้นเรียน</th>
                <th className="py-4 px-6">คาบสอน</th>
                <th className="py-4 px-4 text-center text-emerald-700 bg-emerald-50/40">มาเรียน</th>
                <th className="py-4 px-4 text-center text-red-700 bg-red-50/40">ขาด</th>
                <th className="py-4 px-4 text-center text-amber-700 bg-amber-50/40">สาย</th>
                <th className="py-4 px-4 text-center text-sky-700 bg-sky-50/40">ป่วย</th>
                <th className="py-4 px-4 text-center text-orange-700 bg-orange-50/40">กิจ</th>
                <th className="py-4 px-6 text-right">จัดการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {teacherLogs.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-400 text-xs">
                    ยังไม่มีรายการบันทึกการเช็คชื่อ คลิกคาบสอนในตารางด้านบนเพื่อเริ่มเช็คชื่อ
                  </td>
                </tr>
              ) : (
                teacherLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/50 transition-colors">
                    <td className="py-4 px-6 font-semibold text-slate-800 text-xs">
                      {log.thaiDateStr || formatToThaiBE(log.date)}
                    </td>
                    <td className="py-4 px-6">
                      <div className="font-bold text-slate-800 text-xs flex items-center gap-1.5">
                        <span className="font-mono text-[#0C7C82]">{log.subjectCode}</span>
                        <span>{log.subjectName}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 font-medium">
                        ห้อง {log.className}
                      </div>
                    </td>
                    <td className="py-4 px-6 text-xs text-slate-600 font-mono">
                      {log.periodName}
                    </td>
                    <td className="py-4 px-4 text-center font-bold text-emerald-600 bg-emerald-50/20">
                      {log.summary?.present || 0}
                    </td>
                    <td className="py-4 px-4 text-center font-bold text-red-600 bg-red-50/20">
                      {log.summary?.absent || 0}
                    </td>
                    <td className="py-4 px-4 text-center font-bold text-amber-600 bg-amber-50/20">
                      {log.summary?.late || 0}
                    </td>
                    <td className="py-4 px-4 text-center font-bold text-sky-600 bg-sky-50/20">
                      {log.summary?.sick || 0}
                    </td>
                    <td className="py-4 px-4 text-center font-bold text-orange-600 bg-orange-50/20">
                      {log.summary?.leave || 0}
                    </td>
                    <td className="py-4 px-6 text-right space-x-1">
                      {/* View Action (ดู) */}
                      <button
                        onClick={() => setViewingLog(log)}
                        className="p-2 rounded-xl text-slate-600 hover:text-[#0C7C82] hover:bg-teal-50 transition-colors cursor-pointer"
                        title="ดูรายละเอียด"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                      {/* Edit Action (แก้ไข) */}
                      <button
                        onClick={() => handleEditFromLog(log)}
                        className="p-2 rounded-xl text-slate-600 hover:text-amber-600 hover:bg-amber-50 transition-colors cursor-pointer"
                        title="แก้ไขการเช็คชื่อ"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      {/* Delete Action (ลบ) */}
                      <button
                        onClick={() => handleDeleteLog(log)}
                        className="p-2 rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                        title="ลบ"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Attendance Check Modal (เช็คชื่อนักเรียน) */}
      {isCheckModalOpen && activeAssignment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-fade-in no-print">
          <div className="bg-white rounded-3xl max-w-3xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-slate-100 overflow-hidden">
            {/* Modal Header */}
            <div className="p-6 border-b border-slate-100 flex items-start justify-between bg-slate-50/60">
              <div>
                <span className="text-[11px] font-bold text-teal-700 bg-teal-50 px-2.5 py-1 rounded-full uppercase">
                  {editingLogId ? 'แก้ไขการเช็คชื่อ' : 'บันทึกการเช็คชื่อประจำวัน'}
                </span>
                <h3 className="text-lg font-bold text-slate-800 mt-1">
                  วิชา {activeAssignment.subjectCode} {activeAssignment.subjectName} ({activeAssignment.className})
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  วันที่: <strong>{formatToThaiBE(selectedDate)} (วัน{selectedDayOfWeek || '-'})</strong> • {activeAssignment.periodName}
                </p>
              </div>
              <button
                onClick={() => setIsCheckModalOpen(false)}
                className="p-1 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Summary Counters & Mark All Present action button */}
            <div className="p-4 bg-teal-50/40 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                {/* Button: มีฟังก์ชั่นเช็คมาเรียนทั้งหมด as requested */}
                <button
                  type="button"
                  onClick={handleMarkAllPresent}
                  className="px-3.5 py-1.5 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs cursor-pointer flex items-center gap-1.5 transition-colors"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>เช็คมาเรียนทั้งหมด</span>
                </button>
              </div>

              {/* Status Counters */}
              <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                <span className="px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-800">
                  มา: {liveSummary.present}
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-red-100 text-red-800">
                  ขาด: {liveSummary.absent}
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-amber-100 text-amber-800">
                  สาย: {liveSummary.late}
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-sky-100 text-sky-800">
                  ป่วย: {liveSummary.sick}
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-orange-100 text-orange-800">
                  กิจ: {liveSummary.leave}
                </span>
                <span className="text-slate-500 font-normal">
                  (รวม {liveSummary.total} คน)
                </span>
              </div>
            </div>

            {/* Student List with Status Selection Buttons */}
            <div className="flex-1 overflow-y-auto p-6 space-y-2.5">
              {studentRecords.length === 0 ? (
                <div className="text-center py-8 text-slate-400 text-xs">
                  ยังไม่มีรายชื่อนักเรียนในห้อง {activeAssignment.className}
                </div>
              ) : (
                studentRecords.map((item, index) => (
                  <div
                    key={item.studentId || index}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-2xl border border-slate-100 bg-white hover:bg-slate-50/70 transition-colors shadow-2xs"
                  >
                    <div className="flex items-center gap-3">
                      <span className="w-7 h-7 rounded-xl bg-slate-100 text-slate-600 text-xs font-bold flex items-center justify-center shrink-0">
                        {item.seq || index + 1}
                      </span>
                      <span className="font-semibold text-slate-800 text-sm">
                        {item.studentName}
                      </span>
                    </div>

                    {/* Status Options: มาเรียน, ขาด, สาย, ป่วย, กิจ */}
                    <div className="flex items-center gap-1.5 self-end sm:self-auto">
                      {/* มาเรียน */}
                      <button
                        type="button"
                        onClick={() => handleStatusChange(index, 'present')}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                          item.status === 'present'
                            ? 'bg-emerald-600 text-white shadow-xs font-bold scale-105'
                            : 'bg-slate-100 text-slate-600 hover:bg-emerald-50 hover:text-emerald-700'
                        }`}
                      >
                        มาเรียน
                      </button>

                      {/* ขาด */}
                      <button
                        type="button"
                        onClick={() => handleStatusChange(index, 'absent')}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                          item.status === 'absent'
                            ? 'bg-red-600 text-white shadow-xs font-bold scale-105'
                            : 'bg-slate-100 text-slate-600 hover:bg-red-50 hover:text-red-700'
                        }`}
                      >
                        ขาด
                      </button>

                      {/* สาย */}
                      <button
                        type="button"
                        onClick={() => handleStatusChange(index, 'late')}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                          item.status === 'late'
                            ? 'bg-amber-500 text-white shadow-xs font-bold scale-105'
                            : 'bg-slate-100 text-slate-600 hover:bg-amber-50 hover:text-amber-700'
                        }`}
                      >
                        สาย
                      </button>

                      {/* ป่วย */}
                      <button
                        type="button"
                        onClick={() => handleStatusChange(index, 'sick')}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                          item.status === 'sick'
                            ? 'bg-sky-500 text-white shadow-xs font-bold scale-105'
                            : 'bg-slate-100 text-slate-600 hover:bg-sky-50 hover:text-sky-700'
                        }`}
                      >
                        ป่วย
                      </button>

                      {/* กิจ */}
                      <button
                        type="button"
                        onClick={() => handleStatusChange(index, 'leave')}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                          item.status === 'leave'
                            ? 'bg-orange-500 text-white shadow-xs font-bold scale-105'
                            : 'bg-slate-100 text-slate-600 hover:bg-orange-50 hover:text-orange-700'
                        }`}
                      >
                        กิจ
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Modal Footer */}
            <div className="p-4 border-t border-slate-100 flex items-center justify-end gap-3 bg-slate-50/50">
              <button
                type="button"
                onClick={() => setIsCheckModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 text-xs font-medium hover:bg-slate-100 cursor-pointer"
              >
                ปิด
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={handleSaveAttendance}
                className="px-6 py-2 rounded-xl text-white text-xs font-semibold bg-[#0C7C82] hover:bg-[#096368] shadow-md shadow-[#0C7C82]/20 cursor-pointer flex items-center gap-1.5"
              >
                {isSaving ? (
                  <>
                    <svg className="animate-spin h-3.5 w-3.5 text-white" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                    </svg>
                    <span>กำลังบันทึก...</span>
                  </>
                ) : (
                  <span>บันทึกการเช็คชื่อ</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* View Detail Modal */}
      {viewingLog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-fade-in no-print">
          <div className="bg-white rounded-3xl max-w-lg w-full max-h-[85vh] flex flex-col shadow-2xl border border-slate-100 overflow-hidden">
            <div className="p-6 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <div>
                <h3 className="font-bold text-slate-800 text-base">รายละเอียดการเช็คชื่อ</h3>
                <p className="text-xs text-slate-500">
                  วิชา {viewingLog.subjectCode} {viewingLog.subjectName} • {viewingLog.className} • วันที่ {viewingLog.thaiDateStr}
                </p>
              </div>
              <button
                onClick={() => setViewingLog(null)}
                className="p-1 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 bg-slate-50/70 border-b border-slate-100 flex justify-around text-xs font-bold text-center">
              <div>
                <div className="text-emerald-600 text-base">{viewingLog.summary.present}</div>
                <div className="text-slate-500 text-[10px]">มาเรียน</div>
              </div>
              <div>
                <div className="text-red-600 text-base">{viewingLog.summary.absent}</div>
                <div className="text-slate-500 text-[10px]">ขาด</div>
              </div>
              <div>
                <div className="text-amber-600 text-base">{viewingLog.summary.late}</div>
                <div className="text-slate-500 text-[10px]">สาย</div>
              </div>
              <div>
                <div className="text-sky-600 text-base">{viewingLog.summary.sick}</div>
                <div className="text-slate-500 text-[10px]">ป่วย</div>
              </div>
              <div>
                <div className="text-orange-600 text-base">{viewingLog.summary.leave}</div>
                <div className="text-slate-500 text-[10px]">กิจ</div>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-2">
              {viewingLog.records.map((r, i) => (
                <div
                  key={r.studentId || i}
                  className="flex items-center justify-between p-2.5 rounded-xl border border-slate-100 bg-white text-xs"
                >
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-400 w-5">{r.seq || i + 1}.</span>
                    <span className="font-medium text-slate-800">{r.studentName}</span>
                  </div>
                  <span
                    className={`px-2.5 py-0.5 rounded-full font-bold text-[10px] ${
                      r.status === 'present'
                        ? 'bg-emerald-100 text-emerald-800'
                        : r.status === 'absent'
                        ? 'bg-red-100 text-red-800'
                        : r.status === 'late'
                        ? 'bg-amber-100 text-amber-800'
                        : r.status === 'sick'
                        ? 'bg-sky-100 text-sky-800'
                        : 'bg-orange-100 text-orange-800'
                    }`}
                  >
                    {r.status === 'present'
                      ? 'มาเรียน'
                      : r.status === 'absent'
                      ? 'ขาดเรียน'
                      : r.status === 'late'
                      ? 'มาสาย'
                      : r.status === 'sick'
                      ? 'ลาป่วย'
                      : 'ลากิจ'}
                  </span>
                </div>
              ))}
            </div>

            <div className="p-4 border-t border-slate-100 flex justify-end">
              <button
                type="button"
                onClick={() => setViewingLog(null)}
                className="px-4 py-2 rounded-xl text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
              >
                ปิดหน้าต่าง
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Advance Substitution Modal */}
      {selectedSubAssignment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-fade-in overflow-y-auto no-print">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 sm:p-8 shadow-2xl border border-slate-100 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100 mb-5">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-teal-50 text-[#0C7C82] flex items-center justify-center font-bold">
                  <Users className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-800">
                    จัดสอนแทนล่วงหน้า
                  </h3>
                  <p className="text-xs text-slate-500">
                    วิชา {selectedSubAssignment.subjectCode} {selectedSubAssignment.subjectName} ({selectedSubAssignment.className})
                  </p>
                </div>
              </div>
              <button
                onClick={() => setSelectedSubAssignment(null)}
                className="p-1 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              {/* Course & Teacher Details */}
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 text-xs space-y-1">
                <div>วันสอนตามตาราง: <strong>วัน{selectedSubAssignment.dayOfWeek}</strong> • {selectedSubAssignment.periodName}</div>
                <div>ครูผู้สอนหลัก: <strong>{selectedSubAssignment.teacherName || teacherFullName}</strong></div>
              </div>

              {/* Checkbox: เปิดการจัดสอนแทนวิชานี้ */}
              <div className="p-4 rounded-2xl bg-teal-50/60 border border-teal-200 space-y-3">
                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isSubEnabled}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setIsSubEnabled(checked);
                      if (!checked) {
                        setSubTeacherUsername('');
                      } else {
                        if (!subDate) setSubDate(selectedDate || getTodayISODate());
                      }
                    }}
                    className="w-4 h-4 rounded text-[#0C7C82] focus:ring-[#0C7C82] border-slate-300 cursor-pointer"
                  />
                  <div>
                    <span className="text-xs font-bold text-slate-800 block">
                      ต้องการจัดสอนแทน (ระบุครูสอนแทน)
                    </span>
                    <span className="text-[11px] text-slate-500 font-normal block">
                      เลือกครูผู้สอนแทนที่มีคาบว่างและกำหนดวันที่สอนแทน
                    </span>
                  </div>
                </label>

                {/* Form inputs when checkbox is enabled */}
                {isSubEnabled && (
                  <div className="pt-3 border-t border-teal-200/80 space-y-3 animate-fade-in">
                    {/* Date picker: วันที่ต้องการให้สอนแทน */}
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 mb-1">
                        วันที่ต้องการให้สอนแทน <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="date"
                        value={subDate}
                        onChange={(e) => setSubDate(e.target.value)}
                        required={isSubEnabled}
                        className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm bg-white font-semibold text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-[#0C7C82] cursor-pointer"
                      />
                    </div>

                    {/* Dropdown: เลือกครูผู้สอนแทน (เฉพาะครูที่มีคาบว่าง) */}
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 mb-1 flex items-center justify-between gap-1">
                        <span>เลือกครูผู้สอนแทน <span className="text-red-500">*</span></span>
                        <span className="text-[10px] text-teal-800 font-medium bg-teal-100 px-2 py-0.5 rounded-md border border-teal-200">
                          แสดงเฉพาะครูที่มีคาบว่าง
                        </span>
                      </label>
                      <select
                        value={subTeacherUsername}
                        onChange={(e) => setSubTeacherUsername(e.target.value)}
                        required={isSubEnabled}
                        className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm bg-white focus:outline-hidden focus:ring-2 focus:ring-[#0C7C82]"
                      >
                        <option value="">-- เลือกครูผู้สอนแทน (เฉพาะครูที่มีคาบว่าง) --</option>
                        {availableSubstituteTeachers.length === 0 ? (
                          <option value="" disabled>
                            -- ไม่มีครูผู้สอนท่านอื่นที่มีคาบว่างในช่วงเวลานี้ --
                          </option>
                        ) : (
                          availableSubstituteTeachers.map((t: AppUser) => (
                            <option key={t.id} value={t.username}>
                              {t.fullName} ({t.username}) • มีคาบว่าง
                            </option>
                          ))
                        )}
                      </select>
                      {availableSubstituteTeachers.length === 0 && (
                        <p className="text-[11px] text-amber-700 mt-1.5 flex items-center gap-1 font-medium">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>ครูท่านอื่นมีตารางสอนติดคาบเรียนในช่วงเวลานี้ทั้งหมด</span>
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Modal Buttons */}
              <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-slate-100">
                {selectedSubAssignment.substituteTeacherUsername && (
                  <button
                    type="button"
                    disabled={isSubSaving}
                    onClick={async () => {
                      setIsSubSaving(true);
                      try {
                        await onUpdateAssignment(selectedSubAssignment.id, {
                          substituteTeacherUsername: '',
                          substituteDate: ''
                        });
                        showToast('success', 'ยกเลิกการสอนแทน เรียบร้อยแล้ว');
                        setSelectedSubAssignment(null);
                      } catch (err) {
                        showToast('error', 'เกิดข้อผิดพลาดในการยกเลิกการสอนแทน');
                      } finally {
                        setIsSubSaving(false);
                      }
                    }}
                    className="px-4 py-2.5 rounded-xl text-xs font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 transition-colors cursor-pointer border border-rose-200 mr-auto"
                  >
                    ยกเลิกการสอนแทน
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setSelectedSubAssignment(null)}
                  className="px-4 py-2.5 rounded-xl text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer transition-colors"
                >
                  ปิด
                </button>

                <button
                  type="button"
                  disabled={isSubSaving}
                  onClick={async () => {
                    if (isSubEnabled) {
                      if (!subTeacherUsername) {
                        showToast('warning', 'กรุณาเลือกครูผู้สอนแทน');
                        return;
                      }
                      if (!subDate) {
                        showToast('warning', 'กรุณาระบุวันที่ต้องการให้สอนแทน');
                        return;
                      }
                    }

                    setIsSubSaving(true);
                    try {
                      await onUpdateAssignment(selectedSubAssignment.id, {
                        substituteTeacherUsername: isSubEnabled ? subTeacherUsername : '',
                        substituteDate: isSubEnabled ? subDate : ''
                      });
                      showToast('success', isSubEnabled ? 'บันทึกการจัดสอนแทนล่วงหน้าเรียบร้อยแล้ว' : 'บันทึกการยกเลิกการสอนแทนเรียบร้อยแล้ว');
                      setSelectedSubAssignment(null);
                    } catch (err) {
                      showToast('error', 'เกิดข้อผิดพลาดในการบันทึกการสอนแทน');
                    } finally {
                      setIsSubSaving(false);
                    }
                  }}
                  className="px-5 py-2.5 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-[#0C7C82] to-[#35B4B0] hover:shadow-md cursor-pointer transition-all active:scale-95 flex items-center gap-1.5"
                >
                  {isSubSaving ? 'กำลังบันทึก...' : 'บันทึกการจัดสอนแทน'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
