'use client';

import { type ChangeEvent, type FormEvent, useState } from 'react';
import { useFormStatus } from 'react-dom';
import { FormSelect } from '@/app/form-select';
import { uploadKycDocumentAction } from '@/app/actions/kyc';

const documentTypeOptions = [
  { value: 'business_registration', label: '企业注册文件（必需）' },
  { value: 'business_license', label: '行业经营许可证（按需）' }
];

const MAX_FILE_BYTES = 10 * 1024 * 1024;

function UploadSubmitButton({ disabled }: { disabled: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button className="primary-button" type="submit" disabled={disabled || pending}>
      {pending ? '正在上传…' : '上传文件'}
    </button>
  );
}

function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function KycDocumentUploader({ editable }: { editable: boolean }) {
  const [fileName, setFileName] = useState('');
  const [fileSize, setFileSize] = useState(0);
  const [localError, setLocalError] = useState('');

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    setFileName(file?.name || '');
    setFileSize(file?.size || 0);
    setLocalError(file && file.size > MAX_FILE_BYTES ? '单个文件不能超过 10MB' : '');
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    if (fileSize > MAX_FILE_BYTES) {
      event.preventDefault();
      setLocalError('单个文件不能超过 10MB');
    }
  }

  if (!editable) {
    return (
      <div className="kyc-upload-locked">
        <strong>当前为只读状态</strong>
        <p>资料审核期间或审核完成后不能修改或新增文件。如需补件，平台会通知你重新开放编辑。</p>
      </div>
    );
  }

  return (
    <form className="kyc-upload-form" action={uploadKycDocumentAction} onSubmit={handleSubmit}>
      <div className="kyc-upload-fields">
        <label className="field">
          <span>文件类型 *</span>
          <FormSelect name="documentType" options={documentTypeOptions} defaultValue="business_registration" required placeholder="请选择文件类型" />
        </label>
      </div>

      <label className={`kyc-file-picker${fileName ? ' has-file' : ''}`}>
        <input
          type="file"
          name="file"
          accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
          required
          onChange={handleFileChange}
        />
        <span className="kyc-file-picker-icon" aria-hidden="true">＋</span>
        <span className="kyc-file-picker-copy">
          <strong>{fileName || '选择企业资质附件'}</strong>
          <small>{fileName ? formatFileSize(fileSize) : '支持 PDF、JPG、PNG，单个文件最大 10MB'}</small>
        </span>
        <span className="kyc-file-picker-action">{fileName ? '重新选择' : '浏览文件'}</span>
      </label>

      {localError ? <p className="kyc-inline-error">{localError}</p> : null}

      <div className="kyc-upload-actions">
        <p>上传后文件会进入私有存储，仅商家本人和平台审核人员可访问。</p>
        <UploadSubmitButton disabled={Boolean(localError)} />
      </div>
    </form>
  );
}
