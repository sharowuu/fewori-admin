'use client';

import { type FormEvent, useEffect, useRef, useState } from 'react';
import { useFormStatus } from 'react-dom';
import { uploadKycDocumentAction } from '@/app/actions/kyc';
import { Notice, Select, Upload } from '@/components/fewori-ui';
import { KycFileCard } from './kyc-file-card';

const documentTypeOptions = [
  { value: 'business_registration', label: '企业注册文件（必需）' },
  { value: 'business_license', label: '行业经营许可证（按需）' }
];

const MAX_FILE_BYTES = 10 * 1024 * 1024;

function UploadStatusSync({ onSettled }: { onSettled: () => void }) {
  const { pending } = useFormStatus();
  const wasPending = useRef(false);

  useEffect(() => {
    if (wasPending.current && !pending) onSettled();
    wasPending.current = pending;
  }, [pending, onSettled]);

  return null;
}

export function KycDocumentUploader({ editable }: { editable: boolean }) {
  const formRef = useRef<HTMLFormElement>(null);
  const [localError, setLocalError] = useState('');
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

  function validateFile(file: File | null) {
    if (!file) {
      setPendingFile(null);
      setLocalError('');
      return false;
    }
    setPendingFile(file);
    if (file.size > MAX_FILE_BYTES) {
      setLocalError('单个文件不能超过 10MB');
      return false;
    }
    setLocalError('');
    return true;
  }

  function handleFileChange(file: File | null) {
    if (!validateFile(file)) {
      setUploading(false);
      return;
    }
    setUploading(true);
    window.requestAnimationFrame(() => {
      formRef.current?.requestSubmit();
    });
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    const fileInput = event.currentTarget.elements.namedItem('file');
    const file = fileInput instanceof HTMLInputElement ? fileInput.files?.[0] ?? null : null;
    if (!file) {
      event.preventDefault();
      setLocalError('请选择要上传的文件');
      setUploading(false);
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      event.preventDefault();
      setLocalError('单个文件不能超过 10MB');
      setUploading(false);
      return;
    }
    setPendingFile(file);
    setUploading(true);
  }

  function handleSettled() {
    setUploading(false);
    setPendingFile(null);
    const fileInput = formRef.current?.elements.namedItem('file');
    if (fileInput instanceof HTMLInputElement) {
      fileInput.value = '';
    }
  }

  if (!editable) {
    return (
      <Notice>
        <p>
          <strong>当前为只读状态。</strong>审核期间或完成后不能修改文件；需补件时平台会通知。
        </p>
      </Notice>
    );
  }

  return (
    <form ref={formRef} className="mui-stack" action={uploadKycDocumentAction} onSubmit={handleSubmit}>
      <UploadStatusSync onSettled={handleSettled} />
      <Select
        name="documentType"
        label="文件类型 *"
        options={documentTypeOptions}
        defaultValue="business_registration"
        required
        placeholder="请选择文件类型"
      />

      <Upload
        name="file"
        label="企业资质附件 *"
        accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
        required
        placeholder="拖拽文件到此处，或点击上传（PDF / JPG / PNG，最大 10MB）"
        hint="上传后仅商家本人和平台审核人员可访问。"
        error={localError || undefined}
        showSelectedFile={false}
        onFileChange={handleFileChange}
      />

      {uploading && pendingFile && !localError ? (
        <div className="mui-file-card-grid">
          <KycFileCard mimeType={pendingFile.type} filename={pendingFile.name} sizeBytes={pendingFile.size} uploading />
        </div>
      ) : null}
    </form>
  );
}
